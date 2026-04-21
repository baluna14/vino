import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Spin up a throwaway SQLite DB per test run and point Prisma at it
// BEFORE any module that reads @/lib/db is imported. All handler and
// lib imports are deferred through dynamic import() inside beforeAll.

const tmpDir = mkdtempSync(path.join(tmpdir(), "wine-journal-cascade-"));
const dbPath = path.join(tmpDir, "test.db");
process.env.DATABASE_URL = `file:${dbPath}`;

type Prisma = typeof import("@prisma/client").PrismaClient.prototype;
type Handler = {
  PATCH: (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
  DELETE: (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
};

let prisma: Prisma;
let handler: Handler;

async function seedWine(args: {
  displayName: string;
  normalizedName: string;
  vintage: number | null;
  recordPrice?: number;
  recordNotes?: string | null;
  recordPhotoKey?: string | null;
}) {
  const wine = await prisma.wine.create({
    data: {
      displayName: args.displayName,
      normalizedName: args.normalizedName,
      vintage: args.vintage,
    },
  });
  const record = await prisma.record.create({
    data: {
      wineId: wine.id,
      tastingDate: new Date(),
      price: args.recordPrice ?? 100,
      notes: args.recordNotes ?? null,
      photoKey: args.recordPhotoKey ?? null,
    },
  });
  return { wine, record };
}

function patchReq(body: unknown): Request {
  return new Request("http://test/api/records/x", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function deleteReq(): Request {
  return new Request("http://test/api/records/x", { method: "DELETE" });
}

beforeAll(async () => {
  // Apply migrations against the temp DB.
  execSync(`pnpm prisma migrate deploy`, {
    env: { ...process.env, DATABASE_URL: `file:${dbPath}` },
    stdio: "pipe",
  });

  // Now that the env var is set, import the modules — their
  // top-level PrismaClient() picks up the temp DB URL.
  const db = await import("@/lib/db");
  prisma = db.prisma;
  handler = (await import("@/app/api/records/[id]/route")) as unknown as Handler;
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.record.deleteMany();
  await prisma.wine.deleteMany();
});

describe("DELETE /api/records/[id]", () => {
  it("(a) non-last record → wine remains", async () => {
    const { wine, record: keep } = await seedWine({
      displayName: "Margaux",
      normalizedName: "margaux",
      vintage: 2015,
    });
    const extra = await prisma.record.create({
      data: { wineId: wine.id, tastingDate: new Date(), price: 200 },
    });

    const resp = await handler.DELETE(deleteReq(), { params: Promise.resolve({ id: extra.id }) });
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as { wineDeleted: boolean; wineId: string };
    expect(body.wineDeleted).toBe(false);

    const wineStill = await prisma.wine.findUnique({ where: { id: wine.id } });
    const recordsLeft = await prisma.record.count({ where: { wineId: wine.id } });
    expect(wineStill).not.toBeNull();
    expect(recordsLeft).toBe(1);
    expect(keep.id).toBe(keep.id); // keep the variable used
  });

  it("(b) last record → wine auto-deleted", async () => {
    const { wine, record } = await seedWine({
      displayName: "Lafite",
      normalizedName: "lafite",
      vintage: 2010,
    });

    const resp = await handler.DELETE(deleteReq(), { params: Promise.resolve({ id: record.id }) });
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as { wineDeleted: boolean };
    expect(body.wineDeleted).toBe(true);

    const wineGone = await prisma.wine.findUnique({ where: { id: wine.id } });
    expect(wineGone).toBeNull();
  });
});

describe("PATCH /api/records/[id] — merge-on-edit", () => {
  it("(c) name change matches another existing wine → record moves, source auto-deleted when empty", async () => {
    const source = await seedWine({
      displayName: "Margaux",
      normalizedName: "margaux",
      vintage: 2015,
    });
    const target = await seedWine({
      displayName: "Lafite",
      normalizedName: "lafite",
      vintage: 2015,
    });

    const resp = await handler.PATCH(patchReq({ name: "Lafite" }), {
      params: Promise.resolve({ id: source.record.id }),
    });
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      wineMerged: boolean;
      wineDeleted: boolean;
      wineId: string;
    };
    expect(body.wineMerged).toBe(true);
    expect(body.wineDeleted).toBe(true);
    expect(body.wineId).toBe(target.wine.id);

    const sourceGone = await prisma.wine.findUnique({ where: { id: source.wine.id } });
    expect(sourceGone).toBeNull();

    const targetRecords = await prisma.record.count({ where: { wineId: target.wine.id } });
    expect(targetRecords).toBe(2);
  });

  it("(d) name change to a brand-new key → new wine created", async () => {
    const source = await seedWine({
      displayName: "Margaux",
      normalizedName: "margaux",
      vintage: 2015,
    });

    const resp = await handler.PATCH(patchReq({ name: "Opus One" }), {
      params: Promise.resolve({ id: source.record.id }),
    });
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      wineMerged: boolean;
      wineDeleted: boolean;
      wineId: string;
    };
    expect(body.wineMerged).toBe(true);
    expect(body.wineDeleted).toBe(true);

    // Source deleted.
    const sourceGone = await prisma.wine.findUnique({ where: { id: source.wine.id } });
    expect(sourceGone).toBeNull();

    // New wine exists with the new key.
    const created = await prisma.wine.findFirst({
      where: { normalizedName: "opus one", vintage: 2015 },
    });
    expect(created).not.toBeNull();
    expect(created!.displayName).toBe("Opus One");
    expect(body.wineId).toBe(created!.id);

    // Record now points at the new wine.
    const record = await prisma.record.findUnique({ where: { id: source.record.id } });
    expect(record!.wineId).toBe(created!.id);
  });

  it("(e) name change normalizes to the same key → no-op merge; source wine NOT deleted", async () => {
    const source = await seedWine({
      displayName: "Margaux",
      normalizedName: "margaux",
      vintage: 2015,
    });

    const resp = await handler.PATCH(patchReq({ name: "  MARGAUX  " }), {
      params: Promise.resolve({ id: source.record.id }),
    });
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      wineMerged: boolean;
      wineDeleted: boolean;
      wineId: string;
    };

    // The new key is identical after normalization → no re-key.
    expect(body.wineMerged).toBe(false);
    expect(body.wineDeleted).toBe(false);
    expect(body.wineId).toBe(source.wine.id);

    // Source wine still alive.
    const still = await prisma.wine.findUnique({ where: { id: source.wine.id } });
    expect(still).not.toBeNull();

    // Record still on the source wine.
    const record = await prisma.record.findUnique({ where: { id: source.record.id } });
    expect(record!.wineId).toBe(source.wine.id);
  });
});
