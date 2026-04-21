import { PrismaClient } from "@prisma/client";

// Reuse a single PrismaClient across Next.js dev-mode hot reloads.
// Without this cache, every edit spawns a new client and exhausts
// DB connections. See https://pris.ly/d/help/next-js-best-practices.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
