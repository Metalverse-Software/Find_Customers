import { describe, expect, it } from "vitest";
import { demoAdapter, generateDemoItem } from "@/modules/providers/demo";
import { ProviderError } from "@/modules/providers/types";
import { emptyCriteria, normalizeCriteria } from "@/modules/search/criteria";

const criteria = normalizeCriteria({ ...emptyCriteria(), industries: ["lojistik"], locations: { scope: "selected", include: [{ cityCode: "34" }], exclude: [] }, maxResults: 50 });

describe("DEMO kaynak", () => {
  it("aynı kriterler için aynı kayıtları üretir", () => {
    expect(generateDemoItem(criteria, 5)).toEqual(generateDemoItem(criteria, 5));
  });
  it("kayıtlar gerçek olamayacak biçimde işaretli", () => {
    for (let i = 0; i < 30; i++) {
      const { company } = generateDemoItem(criteria, i);
      expect(company.name).toMatch(/^Örnek /);
      if (company.website) expect(new URL(company.website).hostname.endsWith(".example")).toBe(true);
      for (const e of company.emails ?? []) expect(e.endsWith(".example")).toBe(true);
      for (const p of company.phones ?? []) expect(p.startsWith("+90 000")).toBe(true);
    }
  });
  it("her alan için kaynak bilgisi taşır", () => {
    const item = generateDemoItem(criteria, 0);
    expect(item.fields.name).toMatchObject({ confidence: "high", verified: false });
    expect(item.sourceUrl).toMatch(/\.example\/$/);
  });
  it("ikinci sayfanın ilk denemesinde geçici hata verir, sonra çalışır", async () => {
    process.env.DEMO_PROVIDER_DELAY_MS = "0";
    const first = await demoAdapter.fetchPage(criteria, null, { maxResults: 50, attempt: 1 });
    expect(first.items.length).toBe(21); // 20 + one repeated record
    expect(first.nextCursor).toBe("1");
    await expect(demoAdapter.fetchPage(criteria, "1", { maxResults: 50, attempt: 1 })).rejects.toBeInstanceOf(ProviderError);
    const retry = await demoAdapter.fetchPage(criteria, "1", { maxResults: 50, attempt: 2 });
    expect(retry.items.length).toBe(20);
  });
});
