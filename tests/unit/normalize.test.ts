import { describe, expect, it } from "vitest";
import { normalizeName } from "@/lib/normalize";

describe("normalizeName", () => {
  describe("diacritic stripping", () => {
    it("strips French accents", () => {
      expect(normalizeName("Château")).toBe("chateau");
      expect(normalizeName("café")).toBe("cafe");
    });

    it("handles mixed-accent inputs", () => {
      expect(normalizeName("Château d'Yquem")).toBe("chateau d'yquem");
    });

    it("preserves non-accented unicode (e.g., Hangul)", () => {
      // Hangul syllables aren't combining diacritics; they must survive.
      expect(normalizeName("부르고뉴")).toBe("부르고뉴");
    });
  });

  describe("case folding", () => {
    it("lowercases ASCII", () => {
      expect(normalizeName("CHATEAU")).toBe("chateau");
    });

    it("is case-insensitive across identical names", () => {
      expect(normalizeName("CHATEAU")).toBe(normalizeName("chateau"));
    });
  });

  describe("whitespace", () => {
    it("trims outer whitespace", () => {
      expect(normalizeName("  chateau  ")).toBe("chateau");
    });

    it("collapses internal runs to a single space", () => {
      expect(normalizeName("chateau    margaux")).toBe("chateau margaux");
    });

    it("treats tabs and newlines as whitespace", () => {
      expect(normalizeName("chateau\tmargaux")).toBe("chateau margaux");
      expect(normalizeName("chateau\nmargaux")).toBe("chateau margaux");
      expect(normalizeName("  Cha\t\n Mar  ")).toBe("cha mar");
    });

    it("does not remove whitespace entirely", () => {
      // Regression lock: two-word names must stay two words.
      expect(normalizeName("Chateau Margaux")).not.toBe("chateaumargaux");
      expect(normalizeName("Chateau Margaux")).toBe("chateau margaux");
    });
  });

  describe("punctuation (out of scope — must be preserved)", () => {
    it("keeps apostrophes", () => {
      expect(normalizeName("d'Yquem")).toBe("d'yquem");
    });

    it("keeps hyphens", () => {
      expect(normalizeName("Cotes-du-Rhone")).toBe("cotes-du-rhone");
    });

    it("keeps dots", () => {
      expect(normalizeName("St. Emilion")).toBe("st. emilion");
    });
  });

  describe("edge cases", () => {
    it("returns empty string for empty input", () => {
      expect(normalizeName("")).toBe("");
    });

    it("returns empty string for whitespace-only input", () => {
      expect(normalizeName("   \t\n  ")).toBe("");
    });

    it("is a no-op on already-normalized input", () => {
      const normalized = "chateau margaux";
      expect(normalizeName(normalized)).toBe(normalized);
    });
  });

  describe("cross-equality (the identity contract)", () => {
    it("equates different spellings of the same wine", () => {
      const variants = [
        "Château Margaux",
        "chateau  margaux",
        "  CHATEAU\tMARGAUX  ",
        "Chateau\nMargaux",
      ];
      const canonical = normalizeName(variants[0]);
      for (const v of variants) {
        expect(normalizeName(v)).toBe(canonical);
      }
    });
  });
});
