// Measures a company's own website from its public HTML: mobile setting, form, prices,
// WhatsApp / booking links, social links, copyright year. Pure functions. A negative answer
// is only given when the page could be read in full; otherwise the value is null.
import { trFold } from "@/lib/tr/normalize";
import type { SiteAudit } from "../types";
import { decodeEntities, textOf } from "./extract";

export type PageAudit = {
  mobile: boolean;
  form: boolean;
  price: boolean;
  quickContact: boolean;
  social: boolean;
  copyrightYear: number | null;
  /** The content is drawn by JavaScript (or was cut off), so missing things prove nothing. */
  incomplete: boolean;
};

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : null;
};

function hasMobileSetting(html: string): boolean {
  // A separate mobile site announced with <link rel="alternate" media="only screen and (max-width…)">.
  if ([...html.matchAll(/<link\b[^>]*>/gi)].some((m) => /alternate/i.test(attr(m[0], "rel") ?? "") && /max-width|handheld/i.test(attr(m[0], "media") ?? ""))) return true;
  const tag = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]).find((t) => attr(t, "name")?.toLowerCase() === "viewport");
  if (!tag) return false;
  return !/width\s*=\s*\d/i.test((attr(tag, "content") ?? "").replace(/device-width/gi, ""));
}

const FORM_EMBEDS = /docs\.google\.com\/forms|forms\.gle|typeform\.com|jotform|hsforms|wpforms|wpcf7|contact-form-7|elementor-form|formspree|gform_wrapper|ninja-forms/i;

function hasContactForm(html: string): boolean {
  if (FORM_EMBEDS.test(html)) return true;
  for (const m of html.matchAll(/<form\b[\s\S]*?(?:<\/form>|$)/gi)) {
    const form = m[0];
    const types = [...form.matchAll(/<input\b[^>]*>/gi)].map((i) => (attr(i[0], "type") ?? "text").toLowerCase());
    if (types.includes("password")) continue; // login
    if (/<textarea\b/i.test(form)) return true;
    const fields = types.filter((t) => ["text", "email", "tel", "number", "date"].includes(t)).length;
    if (fields >= 2 && types.some((t) => t === "email" || t === "tel")) return true; // a single e-mail box is a newsletter
  }
  return false;
}

function hasPrice(text: string, links: string[]): boolean {
  for (const m of text.matchAll(/₺\s?\d|\d[\d.,]*\s?(?:₺|TL(?![a-zçğıöşü])|lira(?![a-zçğıöşü]))/gi)) {
    // "Sermayesi: 500.000 TL" is a legal notice, not a price.
    if (!/sermaye|ciro/.test(trFold(text.slice(Math.max(0, m.index - 60), m.index)))) return true;
  }
  return links.some((l) => /fiyat-?list|fiyatlar|ucretler|ucretlendirme|tarifeler|pricing/.test(l));
}

function hasQuickContact(html: string, links: string[]): boolean {
  // Share buttons ("send?text=…" without a number) are not a way to reach the company.
  const withoutShare = html.replace(/(?:api\.whatsapp\.com\/send\/?|wa\.me\/|whatsapp:\/\/send\/?)\?text=/gi, "");
  if (/whatsapp|wa\.me\//i.test(withoutShare)) return true;
  return links.some((l) => /randevu|rezervasyon|booking|appointment|calendly\.com/.test(l));
}

const SOCIAL = /^(?:https?:)?\/\/(?:[a-z-]+\.)?(?:instagram|facebook|linkedin|twitter|x|youtube|tiktok)\.com\/(?!sharer|share|intent|plugins|embed|watch|tr\?|$)[^/?]/i;

function copyrightYear(text: string, now: Date): number | null {
  const years: number[] = [];
  for (const m of text.matchAll(/©|\(c\)|copyright|telif hakk|tüm hakları|her hakkı/gi)) {
    const near = text.slice(Math.max(0, m.index - 40), m.index + 60);
    for (const y of near.matchAll(/(?<!\d)(?:19|20)\d{2}(?!\d)/g)) if (Number(y[0]) <= now.getFullYear() + 1) years.push(Number(y[0]));
  }
  return years.length ? Math.max(...years) : null;
}

export function auditPage(html: string, truncated = false, now = new Date()): PageAudit {
  const text = textOf(html);
  const rawLinks = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => attr(m[0], "href") ?? "");
  const links = rawLinks.map((l) => {
    try {
      return trFold(decodeURIComponent(l));
    } catch {
      return trFold(l);
    }
  });
  const scriptOnly = text.replace(/\s+/g, " ").trim().length < 200 && /<script\b[^>]*\ssrc\s*=/i.test(html);
  return {
    mobile: hasMobileSetting(html),
    form: hasContactForm(html),
    price: hasPrice(text, links),
    quickContact: hasQuickContact(html, links),
    social: rawLinks.some((l) => SOCIAL.test(l.trim())),
    copyrightYear: copyrightYear(text, now),
    incomplete: truncated || scriptOnly,
  };
}

/** Combines the pages of one site. `missedPages`: a contact/about page exists but could not be read. */
export function combineAudits(pages: PageAudit[], site: { https: boolean; responseMs: number; missedPages: boolean }): SiteAudit {
  const incomplete = site.missedPages || pages.some((p) => p.incomplete);
  const found = (key: "form" | "price" | "quickContact" | "social"): boolean | null => (pages.some((p) => p[key]) ? true : incomplete ? null : false);
  const years = pages.map((p) => p.copyrightYear).filter((y): y is number => y !== null);
  return {
    mobile: pages[0].mobile,
    form: found("form"),
    price: found("price"),
    quickContact: found("quickContact"),
    social: found("social"),
    https: site.https,
    responseMs: Math.round(site.responseMs),
    copyrightYear: years.length ? Math.max(...years) : null,
  };
}
