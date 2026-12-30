import { describe, expect, it } from "vitest";
import { isKnownChain } from "@/data/chains";
import { isOwnWebsite } from "@/lib/own-website";
import { websiteDomain } from "@/modules/leads/import";
import { BranchTracker, evaluateOpportunity, failsRequired, type OpportunityFacts } from "@/modules/leads/opportunity";
import { maskFor, placeToItem } from "@/modules/providers/google/places";
import type { SiteAudit } from "@/modules/providers/types";
import { auditPage } from "@/modules/providers/website/audit";
import { crawlSite, type FetchLike } from "@/modules/providers/website/crawler";
import { emptyCriteria, hasErrors, parseCriteria, validateCriteria, type SearchCriteria } from "@/modules/search/criteria";
import { mergeSignals, opportunityReasons, opportunityScore, type SignalKey, type SignalMode } from "@/modules/search/signals";
import { summarizeCriteria } from "@/modules/search/summary";

const now = new Date("2026-12-30T00:00:00Z");
const withSignals = (signals: Partial<Record<SignalKey, SignalMode>>, reviews: Partial<SearchCriteria["opportunity"]["reviews"]> = {}): SearchCriteria => {
  const c = emptyCriteria();
  return { ...c, industries: ["lojistik"], locations: { scope: "country", include: [], exclude: [] }, opportunity: { signals, reviews: { ...c.opportunity.reviews, ...reviews } } };
};
const good: SiteAudit = { mobile: true, form: true, price: true, quickContact: true, social: true, https: true, responseMs: 500, copyrightYear: 2026 };
const facts = (f: Partial<OpportunityFacts> = {}): OpportunityFacts => ({ name: "Yıldız Oto", website: "https://yildizoto.com.tr/", emails: null, site: { status: "ok", audit: good }, reviews: null, ...f });
const one = (key: SignalKey, f: Partial<OpportunityFacts>, reviews = {}) => evaluateOpportunity(withSignals({ [key]: "score" }, reviews), facts(f), now)[0].result;
const site = (a: Partial<SiteAudit>) => ({ site: { status: "ok" as const, audit: { ...good, ...a } } });

describe("fırsat kriterlerinin değerlendirilmesi", () => {
  it("site zayıflıklarını ölçüme göre bulur; bilinmeyeni tahmin etmez", () => {
    const cases: [SignalKey, Partial<SiteAudit>][] = [
      ["notMobile", { mobile: false }],
      ["noForm", { form: false }],
      ["noPrice", { price: false }],
      ["noQuickContact", { quickContact: false }],
      ["insecure", { https: false }],
      ["slow", { responseMs: 3500 }],
      ["outdated", { copyrightYear: 2024 }],
    ];
    for (const [key, weak] of cases) {
      expect(one(key, site(weak)), key).toBe("match");
      expect(one(key, site({})), key).toBe("fail");
      expect(one(key, { site: { status: "unread", reason: "web sitesine ulaşılamadı" } }), key).toBe("unknown");
      expect(one(key, { website: undefined, site: null }), key).toBe("unknown");
      expect(one(key, { website: null, site: null }), key).toBe("fail");
    }
    expect(one("noForm", site({ form: null }))).toBe("unknown");
    expect(one("outdated", site({ copyrightYear: null }))).toBe("unknown");
    expect(one("outdated", site({ copyrightYear: 2025 }))).toBe("fail");
  });

  it("sosyal medyası var, sitesi zayıf: en az iki zayıflık ister", () => {
    expect(one("socialWeakSite", site({ mobile: false, form: false }))).toBe("match");
    expect(one("socialWeakSite", site({ mobile: false }))).toBe("fail");
    expect(one("socialWeakSite", site({ mobile: false, form: null }))).toBe("unknown");
    expect(one("socialWeakSite", site({ mobile: false, form: false, social: false }))).toBe("fail");
  });

  it("aktif işletme: eski yorumlar yalnızca hepsi görülüyorsa olumsuz sayılır", () => {
    const r = (count: number, dates: string[]) => one("activeBusiness", { reviews: { count, rating: 4, dates } });
    expect(r(50, ["2020-01-01T00:00:00Z", "2026-09-01T00:00:00Z"])).toBe("match");
    expect(r(50, ["2024-01-01T00:00:00Z"])).toBe("unknown");
    expect(r(1, ["2024-01-01T00:00:00Z"])).toBe("fail");
    expect(r(0, [])).toBe("fail");
    expect(one("activeBusiness", { reviews: null })).toBe("unknown");
  });

  it("yorum sayısı ve puan aralığı; notta Google verisi yazmaz", () => {
    const rev = (count: number, rating: number | null) => ({ reviews: { count, rating, dates: [] } });
    expect(one("reviewRange", rev(10, 4.2))).toBe("match");
    expect(one("reviewRange", rev(201, 4.2))).toBe("fail");
    expect(one("reviewRange", rev(50, 3.1), { minRating: 4 })).toBe("fail");
    expect(one("reviewRange", rev(50, null), { minRating: 4 })).toBe("fail");
    const [s] = evaluateOpportunity(withSignals({ reviewRange: "score" }), facts(rev(137, 4.7)), now);
    expect(s.note).not.toMatch(/\d/);
  });

  it("sitesi yok, e-posta ve zincir", () => {
    expect(one("noWebsite", { website: null })).toBe("match");
    expect(one("noWebsite", { website: "https://www.instagram.com/yildizoto" })).toBe("match");
    expect(one("noWebsite", {})).toBe("fail");
    expect(one("noWebsite", { website: undefined })).toBe("unknown");
    expect(one("hasEmail", { emails: ["info@yildizoto.com.tr"] })).toBe("match");
    expect(one("hasEmail", { emails: [] })).toBe("fail");
    expect(one("hasEmail", { site: null })).toBe("unknown");
    expect(one("independent", { name: "Köfteci Yusuf Bursa" })).toBe("fail");
    expect(one("independent", {})).toBe("match");
    expect(isKnownChain("SIMIT SARAYI Kadıköy")).toBe(true);
    expect(isKnownChain("BİM")).toBe(true);
    expect(isKnownChain("Karaca Mobilya")).toBe(false);
    expect(isKnownChain("Migrosçu Ahmet")).toBe(false);
  });

  it("zorunlu kriter yalnızca açık uyuşmazlıkta eler", () => {
    const c = withSignals({ notMobile: "required", noForm: "score" });
    expect(failsRequired(evaluateOpportunity(c, facts(site({ form: false })), now))).toBe(true);
    expect(failsRequired(evaluateOpportunity(c, facts(site({ mobile: false })), now))).toBe(false);
    expect(failsRequired(evaluateOpportunity(c, facts({ site: { status: "unread", reason: "x" } }), now))).toBe(false);
  });
});

describe("fırsat puanı", () => {
  const score = (signals: Partial<Record<SignalKey, SignalMode>>, f: Partial<OpportunityFacts>) => opportunityScore(evaluateOpportunity(withSignals(signals), facts(f), now));
  it("ağırlıklı orandır; doğrulanamayan puan kazandırmaz", () => {
    expect(score({}, {})).toBeNull();
    expect(score({ notMobile: "score", noForm: "score" }, site({ mobile: false }))).toBe(60); // 3 / (3+2)
    expect(score({ notMobile: "score", noForm: "score" }, site({ mobile: false, form: null }))).toBe(60);
  });
  it("sitesi olmayan firma site zayıflıklarından, sitesi olan “sitesi yok”tan ceza almaz", () => {
    expect(score({ noWebsite: "score", notMobile: "score", noForm: "score" }, { website: null, site: null })).toBe(100);
    expect(score({ noWebsite: "score", notMobile: "score", noForm: "score" }, site({ mobile: false, form: false }))).toBe(100);
    expect(score({ noWebsite: "score" }, {})).toBe(0);
  });
  it("nedenler en güçlüden başlar; aynı aramada doğrulanan cevap korunur", () => {
    const r = evaluateOpportunity(withSignals({ independent: "score", noForm: "score", notMobile: "score" }), facts(site({ mobile: false, form: false })), now);
    expect(opportunityReasons(r)).toEqual(["mobil uyumsuz", "form yok", "bağımsız"]);
    const unknown = evaluateOpportunity(withSignals({ notMobile: "score" }), facts({ site: null }), now);
    expect(mergeSignals(r, unknown)[0].result).toBe("match");
  });
});

describe("şube tespiti", () => {
  const run = (rows: [string, string, string | null][]) => {
    const t = new BranchTracker();
    rows.forEach(([name, address, website], i) => t.add(String(i), { name, address, website, location: { cityCode: "34", district: "Kadıköy" } }));
    return t.repeatedRecords().size;
  };
  it("aynı site 3 adreste ya da aynı ad 4 adreste ise şubedir", () => {
    expect(run([1, 2, 3].map((i) => [`Lezzet ${i}`, `Adres ${i}`, "https://lezzet.com.tr/"]))).toBe(3);
    expect(run([1, 2, 3, 4].map((i) => [`Lezzet Durağı - Şube ${i}`, `Adres ${i}`, null]))).toBe(4);
    expect(run([1, 2, 3].map((i) => ["Lezzet Durağı", `Adres ${i}`, null]))).toBe(0);
  });
  it("aynı adres, ortak sosyal medya alan adı ya da farklı siteler şube sayılmaz", () => {
    expect(run([1, 2, 3, 4].map(() => ["Lezzet", "Aynı adres", "https://lezzet.com.tr/"]))).toBe(0);
    expect(run([1, 2, 3].map((i) => [`Firma ${i}`, `Adres ${i}`, `https://instagram.com/f${i}`]))).toBe(0);
    expect(run([1, 2, 3, 4].map((i) => ["Merkez Eczanesi", `Adres ${i}`, `https://merkez${i}.com/`]))).toBe(0);
  });
});

describe("site ölçümü", () => {
  const filler = `<p>${"Uzun yıllardır müşterilerimize hizmet veriyoruz. ".repeat(8)}</p>`;
  const a = (html: string) => auditPage(html + filler, false, now);
  it("mobil görünüm ayarı", () => {
    expect(a(`<meta name="viewport" content="width=device-width, initial-scale=1">`).mobile).toBe(true);
    expect(a(`<meta content=width=device-width name=viewport>`).mobile).toBe(true);
    expect(a(`<meta name="viewport" content="width=1024">`).mobile).toBe(false);
    expect(a("").mobile).toBe(false);
  });
  it("iletişim formu: arama, giriş ve bülten kutusu form sayılmaz", () => {
    expect(a(`<form><input name=ad><input type=email><textarea></textarea></form>`).form).toBe(true);
    expect(a(`<form><input type="text"><input type="tel"></form>`).form).toBe(true);
    expect(a(`<form><input type="search"></form><form><input type="email"></form><form><input type="email"><input type="password"></form>`).form).toBe(false);
    expect(a(`<iframe src="https://docs.google.com/forms/d/x"></iframe>`).form).toBe(true);
  });
  it("fiyat: sermaye tutarı fiyat değildir", () => {
    expect(a("<p>Kesim 350 TL</p>").price).toBe(true);
    expect(a("<p>₺1.250</p>").price).toBe(true);
    expect(a(`<a href="/fiyat-listesi">Fiyatlar</a>`).price).toBe(true);
    expect(a("<p>Şirket sermayesi: 500.000 TL</p>").price).toBe(false);
    expect(a("<p>Fiyat teklifi için arayın</p>").price).toBe(false);
  });
  it("WhatsApp, randevu ve sosyal medya; paylaş düğmeleri sayılmaz", () => {
    expect(a(`<a href="https://wa.me/905321112233">Yaz</a>`).quickContact).toBe(true);
    expect(a(`<a href="/online-randevu">Randevu</a>`).quickContact).toBe(true);
    expect(a(`<a href="https://api.whatsapp.com/send?text=x">Paylaş</a>`).quickContact).toBe(false);
    expect(a(`<a href="https://www.instagram.com/firma">i</a>`).social).toBe(true);
    expect(a(`<a href="https://www.facebook.com/sharer/sharer.php?u=x">p</a>`).social).toBe(false);
  });
  it("telif yılı ve JavaScript ile çizilen sayfa", () => {
    expect(a("<p>© 2015-2021 Firma</p>").copyrightYear).toBe(2021);
    expect(a("<p>1987'den beri</p>").copyrightYear).toBeNull();
    expect(auditPage(`<div id="root"></div><script src="/app.js"></script>`).incomplete).toBe(true);
    expect(a("").incomplete).toBe(false);
  });

  const crawl = (pages: Record<string, string>) => {
    const fetchImpl: FetchLike = async (url) => {
      if (!(url in pages)) {
        if (url.startsWith("https:") && !Object.keys(pages).some((p) => p.startsWith("https:"))) throw new TypeError("bağlanılamadı");
        return new Response("", { status: 404 });
      }
      return new Response(pages[url], { headers: { "content-type": "text/html" } });
    };
    let t = 0;
    return crawlSite("https://firma.com.tr", { fetchImpl, skipDnsCheck: true, sleep: async () => {}, clock: () => (t += 3500) });
  };
  it("https yanıt vermezse http dener ve güvensiz olarak işaretler; süreyi ölçer", async () => {
    const r = await crawl({ "http://firma.com.tr/": filler });
    expect(r).toMatchObject({ ok: true, audit: { https: false, mobile: false, form: false, responseMs: 3500 } });
  });
  it("iletişim sayfası okunamadıysa “form yok” demez", async () => {
    const r = await crawl({ "https://firma.com.tr/": `<a href="/iletisim">İletişim</a>${filler}` });
    expect(r).toMatchObject({ ok: true, audit: { https: true, form: null, quickContact: null } });
  });
  it("sosyal medya sayfasını firma sitesi gibi okumaz", async () => {
    expect(await crawlSite("https://www.instagram.com/firma")).toMatchObject({ ok: false, requests: 0 });
    expect(isOwnWebsite("https://firma.com.tr")).toBe(true);
    expect(websiteDomain("https://www.instagram.com/firma")).toBeNull();
  });
});

describe("Google alanları ve kriter doğrulama", () => {
  it("yorum alanlarını yalnızca gerekince ister ve ücreti ona göre hesaplar", () => {
    expect(maskFor({ fields: "contact" }, { notMobile: "score" })).toMatchObject({ price: 0.035, reviews: false });
    const range = maskFor({ fields: "contact" }, { reviewRange: "score" });
    expect(range.price).toBe(0.035);
    expect(range.mask).toContain("places.userRatingCount");
    expect(range.mask).not.toContain("places.reviews");
    expect(maskFor({ fields: "contact" }, { activeBusiness: "score" })).toMatchObject({ price: 0.04, mask: expect.arrayContaining(["places.reviews"]) });
    expect(maskFor({ fields: "basic" }, { activeBusiness: "score" })).toMatchObject({ price: 0.032, reviews: false });
  });
  it("istenmeyen web sitesi alanı “yok” değil “bilinmiyor”dur; Instagram adresi site sayılmaz", () => {
    const p = { id: "x", displayName: { text: "A" }, websiteUri: "https://instagram.com/a" };
    expect(placeToItem(p, false)?.company.website).toBeNull();
    expect(placeToItem(p, false, { contact: false, reviews: false })?.company.website).toBeUndefined();
  });
  it("çelişkileri hata, sınırları not olarak bildirir", () => {
    const has = (c: SearchCriteria) => hasErrors(validateCriteria(c));
    expect(has(withSignals({ noWebsite: "score", notMobile: "score" }))).toBe(false);
    expect(has(withSignals({ noWebsite: "required", notMobile: "required" }))).toBe(true);
    expect(has({ ...withSignals({ notMobile: "required" }), website: "none" })).toBe(true);
    expect(has({ ...withSignals({ noWebsite: "required" }), website: "has" })).toBe(true);
    expect(has(withSignals({ reviewRange: "score" }, { minCount: 300 }))).toBe(true);
    const csv = validateCriteria({ ...withSignals({ activeBusiness: "score", noForm: "score" }), sources: ["csv"] });
    expect(csv.filter((i) => i.step === "firsat")).toHaveLength(2);
  });
  it("eski kayıtlı kriterler okunur; özet Türkçe yazılır", () => {
    const old: Record<string, unknown> = { ...emptyCriteria() };
    delete old.opportunity;
    const p = parseCriteria(old);
    expect(p.ok && p.criteria.opportunity.signals).toEqual({});
    const s = summarizeCriteria(withSignals({ independent: "required", reviewRange: "score", noForm: "score" }));
    expect(s).toContain("Zorunlu fırsat kriterleri: bağımsız işletme.");
    expect(s).toContain("Fırsat puanına katkı: yorumlar (10–200 yorum) ve iletişim formu yok.");
  });
});
