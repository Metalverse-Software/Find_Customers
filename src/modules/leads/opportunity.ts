// Decides the chosen opportunity signals for one company. Pure functions.
import { isKnownChain } from "@/data/chains";
import { provinceByCode } from "@/data/locations";
import { isOwnWebsite } from "@/lib/own-website";
import { normalizeCompanyName, trSearchKey } from "@/lib/tr/normalize";
import type { ReviewFacts, SiteCheck } from "@/modules/providers/types";
import type { SearchCriteria } from "@/modules/search/criteria";
import type { CandidateCompany } from "@/modules/search/match";
import { SIGNAL_KEYS, SITE_SIGNALS, type SignalKey, type SignalOutcome, type SignalResult } from "@/modules/search/signals";

export const SLOW_MS = 3000;
export const ACTIVE_MONTHS = 6;

export type OpportunityFacts = {
  name: string;
  /** undefined: the source cannot tell; null: the source lists no website. */
  website: string | null | undefined;
  emails: string[] | null | undefined;
  site: SiteCheck | null;
  reviews: ReviewFacts | null;
};

type Verdict = [SignalOutcome, string];

/** true → match, false → fail, null → unknown. */
const verdict = (v: boolean | null, yes: string, no: string, unknown: string): Verdict => (v === null ? ["unknown", unknown] : v ? ["match", yes] : ["fail", no]);

function siteVerdict(key: SignalKey, f: OpportunityFacts, now: Date): Verdict {
  if (f.website === undefined) return ["unknown", "Doğrulanamadı: kaynak web sitesi bilgisi vermiyor"];
  if (!isOwnWebsite(f.website)) return ["fail", "Kendi web sitesi yok"];
  if (!f.site) return ["unknown", "Doğrulanamadı: site okunmadı"];
  if (f.site.status !== "ok") return ["unknown", `Doğrulanamadı: ${f.site.reason}`];
  const a = f.site.audit;
  const absent = (v: boolean | null) => (v === null ? null : !v);
  const partial = "Doğrulanamadı: sayfanın tamamı okunamadı";
  switch (key) {
    case "notMobile":
      return verdict(absent(a.mobile), "Sayfada mobil görünüm ayarı yok", "Mobil görünüm ayarı var", partial);
    case "noForm":
      return verdict(absent(a.form), "Okunan sayfalarda iletişim formu yok", "İletişim formu var", partial);
    case "noPrice":
      return verdict(absent(a.price), "Okunan sayfalarda fiyat bilgisi yok", "Fiyat bilgisi var", partial);
    case "noQuickContact":
      return verdict(absent(a.quickContact), "WhatsApp ya da online randevu bağlantısı yok", "WhatsApp ya da online randevu bağlantısı var", partial);
    case "insecure":
      return verdict(!a.https, "Site http ile açılıyor", "Site https ile açılıyor", "");
    case "slow": {
      const sec = (a.responseMs / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
      return verdict(a.responseMs > SLOW_MS, `Ana sayfa ${sec} saniyede yanıt verdi`, `Ana sayfa ${sec} saniyede yanıt verdi`, "");
    }
    case "outdated":
      return verdict(
        a.copyrightYear === null ? null : a.copyrightYear <= now.getFullYear() - 2,
        `Alt bilgideki telif yılı ${a.copyrightYear}`,
        `Alt bilgideki telif yılı ${a.copyrightYear}`,
        "Doğrulanamadı: sitede telif yılı bulunamadı",
      );
    default: {
      if (a.social === null) return ["unknown", partial];
      if (!a.social) return ["fail", "Sitede sosyal medya bağlantısı yok"];
      const weak: SignalKey[] = ["notMobile", "noForm", "noQuickContact", "insecure", "slow", "outdated"];
      const outcomes = weak.map((k) => siteVerdict(k, f, now)[0]);
      const hits = outcomes.filter((o) => o === "match").length;
      if (hits >= 2) return ["match", `Sosyal medya bağlantısı var, sitede ${hits} zayıflık bulundu`];
      return hits + outcomes.filter((o) => o === "unknown").length >= 2
        ? ["unknown", "Doğrulanamadı: sitenin zayıflıkları tam ölçülemedi"]
        : ["fail", "Sosyal medya bağlantısı var, sitede belirgin zayıflık yok"];
    }
  }
}

/** Review texts, counts and dates never appear in the notes: Google's terms forbid storing them. */
function reviewVerdict(key: SignalKey, criteria: SearchCriteria, r: ReviewFacts | null, now: Date): Verdict {
  if (!r) return ["unknown", "Doğrulanamadı: kaynak yorum bilgisi vermiyor"];
  if (key === "reviewRange") {
    const { minCount, maxCount, minRating, maxRating } = criteria.opportunity.reviews;
    const okCount = (minCount === null || r.count >= minCount) && (maxCount === null || r.count <= maxCount);
    const needsRating = minRating !== null || maxRating !== null;
    const okRating = !needsRating || (r.rating !== null && (minRating === null || r.rating >= minRating) && (maxRating === null || r.rating <= maxRating));
    return verdict(okCount && okRating, "Yorum sayısı ve puanı seçtiğiniz aralıkta", "Yorum sayısı ya da puanı seçtiğiniz aralığın dışında", "");
  }
  const since = new Date(now);
  since.setMonth(since.getMonth() - ACTIVE_MONTHS);
  if (r.dates.some((d) => new Date(d) >= since)) return ["match", "Son 6 ayda yorum almış"];
  // The source shows only a few reviews per place, not necessarily the newest ones.
  if (r.dates.length >= r.count) return ["fail", "Son 6 ayda yorum almamış"];
  return ["unknown", "Doğrulanamadı: Google'ın gösterdiği birkaç yorum 6 aydan eski, daha yenisi olabilir"];
}

function decide(key: SignalKey, criteria: SearchCriteria, f: OpportunityFacts, now: Date): Verdict {
  if ((SITE_SIGNALS as readonly string[]).includes(key)) return siteVerdict(key, f, now);
  switch (key) {
    case "activeBusiness":
    case "reviewRange":
      return reviewVerdict(key, criteria, f.reviews, now);
    case "independent":
      if (isKnownChain(f.name)) return ["fail", "Bilinen bir zincirin adını taşıyor"];
      return ["match", "Zincir belirtisi bulunmadı"]; // branches found later are corrected in runner.ts
    case "noWebsite":
      if (f.website === undefined) return ["unknown", "Doğrulanamadı: kaynak web sitesi bilgisi vermiyor"];
      if (!f.website) return ["match", "Kaynakta kayıtlı web sitesi yok"];
      return isOwnWebsite(f.website) ? ["fail", "Web sitesi var"] : ["match", "Yalnızca sosyal medya ya da pazar yeri sayfası var"];
    default:
      if (f.emails?.length) return ["match", "Kurumsal e-posta adresi bulundu"];
      if (f.website !== undefined && !isOwnWebsite(f.website)) return ["fail", "E-postanın yazabileceği bir sitesi yok"];
      return f.site?.status === "ok" ? ["fail", "Okunan sayfalarda kendi alan adından kurumsal e-posta yok"] : ["unknown", "Doğrulanamadı: site okunamadı"];
  }
}

export function evaluateOpportunity(criteria: SearchCriteria, facts: OpportunityFacts, now = new Date()): SignalResult[] {
  return SIGNAL_KEYS.flatMap((key) => {
    const mode = criteria.opportunity.signals[key];
    if (!mode) return [];
    const [result, note] = decide(key, criteria, facts, now);
    return [{ key, mode, result, note }];
  });
}

/** A required signal rejects only on a clear mismatch; "doğrulanamadı" keeps the company. */
export const failsRequired = (results: SignalResult[]) => results.some((r) => r.mode === "required" && r.result === "fail");

/**
 * Finds businesses that appear at several addresses within one search: the same website at
 * 3+ addresses, or the same name at 4+ addresses without different websites (independent
 * shops often share a common name such as "Merkez Eczanesi").
 */
export class BranchTracker {
  private groups = new Map<string, { addresses: Set<string>; domains: Set<string>; records: Set<string> }>();

  private keys(c: CandidateCompany): { domain: string | null; name: string | null } {
    let domain: string | null = null;
    if (c.website && isOwnWebsite(c.website)) {
      try {
        domain = new URL(/^https?:\/\//i.test(c.website) ? c.website : `https://${c.website}`).hostname.toLowerCase().replace(/^www\./, "");
      } catch {
        /* unusable URL */
      }
    }
    // "Örnek Kahve - Kadıköy Şubesi" → "ornek kahve"
    const drop = new Set(["sube", "subesi", ...[provinceByCode(c.location?.cityCode ?? "")?.name, c.location?.district].flatMap((x) => trSearchKey(x).split(" "))]);
    const name = normalizeCompanyName(c.name.split(/\s[-–—|]\s|\(/)[0])
      .split(" ")
      .filter((w) => !drop.has(w))
      .join(" ");
    return { domain, name: name.length >= 4 ? name : null };
  }

  add(recordId: string, c: CandidateCompany): void {
    const address = trSearchKey(c.address);
    if (!address) return;
    const { domain, name } = this.keys(c);
    for (const key of [domain && `d:${domain}`, name && `n:${name}`]) {
      if (!key) continue;
      const g = this.groups.get(key) ?? { addresses: new Set(), domains: new Set(), records: new Set() };
      g.addresses.add(address);
      if (domain) g.domains.add(domain);
      g.records.add(recordId);
      this.groups.set(key, g);
    }
  }

  repeatedRecords(): Set<string> {
    const out = new Set<string>();
    for (const [key, g] of this.groups) {
      if (key.startsWith("d:") ? g.addresses.size >= 3 : g.addresses.size >= 4 && g.domains.size <= 1) g.records.forEach((r) => out.add(r));
    }
    return out;
  }
}
