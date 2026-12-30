// Pulls public, corporate contact details out of a company's own web page. Pure functions.
import { PROVINCES, type LocationRef } from "@/data/locations";
import { trSearchKey } from "@/lib/tr/normalize";

export type PageFacts = {
  name: string | null;
  description: string | null;
  emails: string[];
  phones: string[];
  address: string | null;
  location: LocationRef | null;
  /** Same-site links that look like contact / about pages. */
  contactLinks: string[];
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n] ?? m);
}

export function textOf(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|tr|h\d|address)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*/g, "\n");
}

function meta(html: string, attr: "name" | "property", key: string): string | null {
  const re = new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]*>`, "i");
  const tag = re.exec(html)?.[0];
  const content = tag && /content=["']([^"']*)["']/i.exec(tag)?.[1];
  return content ? decodeEntities(content).trim() || null : null;
}

/** Host without "www.", lower-case. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function sameSite(host: string, site: string): boolean {
  return host === site || host.endsWith(`.${site}`);
}

// Role addresses a company publishes for business contact. Person-like local parts
// ("ayse.yilmaz") are skipped: they are personal data under KVKK and not needed for B2B outreach.
const ROLE_LOCAL = /^(info|bilgi|iletisim|contact|satis|sales|destek|support|muhasebe|ik|insankaynaklari|hr|siparis|order|teklif|export|ihracat|ithalat|lojistik|operasyon|merkez|genel|office|ofis|hello|merhaba|musteri|customer|pazarlama|marketing|kurumsal|yonetim|admin|mail|email|eposta|servis|service)([._-]?[a-z0-9]+)?$/;

export function isRoleEmail(email: string): boolean {
  const local = email.split("@")[0].toLowerCase();
  return ROLE_LOCAL.test(local);
}

function extractEmails(html: string, text: string, site: string): string[] {
  const found = new Set<string>();
  const candidates = [
    ...[...html.matchAll(/mailto:([^"'?>\s]+)/gi)].map((m) => decodeURIComponent(decodeEntities(m[1]))),
    ...[...text.replace(/\s*(\[at\]|\(at\)|\s@\s)\s*/gi, "@").matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)].map((m) => m[0]),
  ];
  for (const raw of candidates) {
    const email = raw.trim().toLowerCase().replace(/\.$/, "");
    const domain = email.split("@")[1];
    if (!domain || !sameSite(domain, site)) continue; // only the company's own domain
    if (!isRoleEmail(email)) continue;
    found.add(email);
  }
  return [...found];
}

/** "+90 212 123 45 67" from any common Turkish notation; null if it is not a Turkish landline/mobile/444/850 number. */
export function normalizeTrPhone(raw: string, sample = false): string | null {
  let d = raw.replace(/\D/g, "");
  // Sample pages use the unassigned "+90 000" prefix so they can never be a real number.
  if (sample) {
    const s = d.replace(/^(0090|90)/, "");
    if (/^000\d{7}$/.test(s)) return `+90 ${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6, 8)} ${s.slice(8)}`;
  }
  if (d.startsWith("0090")) d = d.slice(4);
  else if (d.startsWith("90") && d.length === 12) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 11) d = d.slice(1);
  if (/^444\d{4}$/.test(d)) return `444 ${d.slice(3, 4)} ${d.slice(4)}`;
  if (d.length !== 10 || !/^[2-5]|^8[05]0/.test(d)) return null;
  if (/^(\d)\1+$/.test(d.slice(3))) return null; // 000 0000 style placeholders
  return `+90 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}

function extractPhones(html: string, text: string, sample: boolean): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/href=["']tel:([^"']+)["']/gi)) {
    const p = normalizeTrPhone(decodeURIComponent(m[1]), sample);
    if (p) found.add(p);
  }
  for (const m of text.matchAll(/(?:\+\s?90|0090|\b0)?[\s(.-]*\(?([2-58]\d{2})\)?[\s.-]*(\d{3})[\s.-]*(\d{2})[\s.-]*(\d{2})\b|\b444[\s.-]?\d[\s.-]?\d{3}\b/g)) {
    const p = normalizeTrPhone(m[0], sample);
    if (p) found.add(p);
  }
  return [...found].slice(0, 5);
}

type JsonLdOrg = { name?: string; description?: string; telephone?: string | string[]; email?: string | string[]; address?: unknown };

function jsonLdOrganizations(html: string): JsonLdOrg[] {
  const out: JsonLdOrg[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1].trim());
      const nodes = (Array.isArray(data) ? data : data["@graph"] ? data["@graph"] : [data]) as Record<string, unknown>[];
      for (const n of nodes) {
        const type = ([] as unknown[]).concat(n["@type"] ?? []).map(String);
        if (type.some((t) => /Organization|LocalBusiness|Corporation|Store|Company/i.test(t))) out.push(n as JsonLdOrg);
      }
    } catch {
      /* invalid JSON-LD is ignored */
    }
  }
  return out;
}

/** Finds a province (and a valid district of it) mentioned in an address text. */
export function locationFromText(text: string): LocationRef | null {
  const key = ` ${trSearchKey(text)} `;
  const hits = PROVINCES.filter((p) => key.includes(` ${trSearchKey(p.name)} `));
  if (!hits.length) return null;
  // Prefer the province whose district also appears in the text.
  for (const p of hits) {
    const district = p.districts.find((d) => key.includes(` ${trSearchKey(d)} `) && trSearchKey(d) !== trSearchKey(p.name));
    if (district) return { cityCode: p.code, district };
  }
  return hits.length === 1 ? { cityCode: hits[0].code } : null;
}

function addressFrom(org: JsonLdOrg | undefined, text: string): string | null {
  const a = org?.address;
  if (a && typeof a === "object" && !Array.isArray(a)) {
    const r = a as Record<string, string>;
    const parts = [r.streetAddress, r.addressLocality, r.addressRegion, r.postalCode].filter(Boolean).map((s) => decodeEntities(String(s)).trim());
    if (parts.length) return parts.join(", ");
  } else if (typeof a === "string" && a.trim()) return a.trim();
  // Fallback: a line labelled "Adres:" on the page.
  const m = /(?:^|\n)\s*Adres\s*[:：]\s*([^\n]{10,200})/i.exec(text);
  return m ? m[1].trim() : null;
}

function cleanTitle(title: string): string {
  return title.split(/\s[|–—-]\s|\s[|]\s?/)[0].trim();
}

const CONTACT_WORDS = /(iletisim|ileti%C5%9Fim|contact|bize-ulasin|bize-ula%C5%9F%C4%B1n|hakkimizda|hakk%C4%B1m%C4%B1zda|about|kurumsal)/i;

export function extractPageFacts(html: string, pageUrl: string): PageFacts {
  const site = hostOf(pageUrl) ?? "";
  const text = textOf(html);
  const orgs = jsonLdOrganizations(html);
  const org = orgs[0];
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const name =
    (org?.name && decodeEntities(String(org.name)).trim()) ||
    meta(html, "property", "og:site_name") ||
    (title ? cleanTitle(decodeEntities(title)) : null) ||
    null;
  const description = (org?.description && String(org.description)) || meta(html, "name", "description") || meta(html, "property", "og:description");
  const emails = new Set(extractEmails(html, text, site));
  const sample = site.endsWith(".example");
  const phones = new Set(extractPhones(html, text, sample));
  for (const o of orgs) {
    for (const e of ([] as string[]).concat(o.email ?? [])) extractEmails(`mailto:${e}`, "", site).forEach((x) => emails.add(x));
    for (const t of ([] as string[]).concat(o.telephone ?? [])) {
      const p = normalizeTrPhone(String(t), sample);
      if (p) phones.add(p);
    }
  }
  const address = addressFrom(org, text);
  const location = address ? locationFromText(address) : null;

  const contactLinks: string[] = [];
  for (const m of html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(decodeEntities(m[1]), pageUrl);
      const h = u.hostname.toLowerCase().replace(/^www\./, "");
      if (!/^https?:$/.test(u.protocol) || !sameSite(h, site)) continue;
      if (CONTACT_WORDS.test(u.pathname) && !contactLinks.includes(u.href)) contactLinks.push(u.href);
    } catch {
      /* skip bad links */
    }
  }

  return {
    name: name ? name.slice(0, 160) : null,
    description: description ? decodeEntities(description).trim().slice(0, 300) || null : null,
    emails: [...emails],
    phones: [...phones],
    address: address ? address.slice(0, 300) : null,
    location,
    contactLinks: contactLinks.slice(0, 5),
  };
}
