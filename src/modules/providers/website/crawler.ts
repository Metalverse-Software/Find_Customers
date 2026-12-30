// Reads a company's own public website politely: robots.txt, short timeouts, size cap,
// a few pages per site, a pause between requests, and no private/internal addresses.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { LocationRef } from "@/data/locations";
import { isOwnWebsite } from "@/lib/own-website";
import type { SiteAudit } from "../types";
import { auditPage, combineAudits, type PageAudit } from "./audit";
import { extractPageFacts, hostOf, type PageFacts } from "./extract";
import { isAllowed, parseRobots, type RobotsRules } from "./robots";
import { sampleResponseMs, sampleSiteHtml } from "./sample";

export type FetchLike = (url: string, init: { signal: AbortSignal; headers: Record<string, string>; redirect: "manual" }) => Promise<Response>;

export type CrawlOptions = {
  fetchImpl?: FetchLike;
  userAgent?: string;
  timeoutMs?: number;
  maxBytes?: number;
  maxPages?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Skip the DNS check (tests). */
  skipDnsCheck?: boolean;
  /** Clock in milliseconds (tests). */
  clock?: () => number;
};

type Fact<T> = { value: T; url: string };

export type SiteFacts = {
  name: Fact<string> | null;
  description: Fact<string> | null;
  address: Fact<string> | null;
  location: Fact<LocationRef> | null;
  emails: Fact<string>[];
  phones: Fact<string>[];
  pagesRead: string[];
};

export type CrawlResult = { ok: true; facts: SiteFacts; audit?: SiteAudit; requests: number } | { ok: false; reason: string; requests: number };

export const DEFAULT_USER_AGENT = "MusteriBulucuBot/1.0 (+https://findcustomers.io/bot)";

const PRIVATE_V4 = [/^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) return PRIVATE_V4.some((r) => r.test(ip));
  const v6 = ip.toLowerCase();
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80") || v6.startsWith("::ffff:");
}

/** Refuses URLs that could reach internal services (SSRF). */
export async function assertPublicUrl(url: URL, skipDns = false): Promise<void> {
  if (!/^https?:$/.test(url.protocol)) throw new Error("Yalnızca http ve https adresleri okunur.");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Standart dışı port.");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Yerel adres.");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Özel ağ adresi.");
    return;
  }
  if (skipDns) return;
  const addrs = await lookup(host, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("Özel ağ adresine çözümleniyor.");
}

const isSampleHost = (host: string) => host.endsWith(".example");

async function readLimited(res: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) return { text: "", truncated: false };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      truncated = true;
      break;
    }
    chunks.push(value);
  }
  return { text: new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks)), truncated };
}

/**
 * Fetches one URL, following at most 3 same-site redirects. Returns null on any non-HTML
 * or failed response. Sample hosts (.example) are answered from built-in sample pages.
 */
async function fetchPage(url: string, site: string, o: Required<Omit<CrawlOptions, "fetchImpl">> & { fetchImpl: FetchLike }): Promise<{ html: string; url: string; truncated: boolean } | null> {
  let current = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (isSampleHost(current.hostname)) {
      const html = sampleSiteHtml(current);
      return html === null ? null : { html, url: current.href, truncated: false };
    }
    await assertPublicUrl(current, o.skipDnsCheck);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs);
    try {
      const res = await o.fetchImpl(current.href, {
        signal: ctrl.signal,
        redirect: "manual",
        headers: { "User-Agent": o.userAgent, Accept: "text/html,application/xhtml+xml", "Accept-Language": "tr-TR,tr;q=0.9" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return null;
        const next = new URL(loc, current);
        const h = hostOf(next.href);
        if (!h || (h !== site && !h.endsWith(`.${site}`) && !site.endsWith(`.${h}`))) return null; // never leave the company's site
        current = next;
        continue;
      }
      if (!res.ok) return null;
      const type = res.headers.get("content-type") ?? "";
      if (type && !/html/i.test(type)) return null;
      const { text, truncated } = await readLimited(res, o.maxBytes);
      return { html: text, url: current.href, truncated };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function loadRobots(origin: string, o: Required<Omit<CrawlOptions, "fetchImpl">> & { fetchImpl: FetchLike }): Promise<RobotsRules & { unreachable?: boolean }> {
  const host = new URL(origin).hostname;
  if (isSampleHost(host)) return { allow: [], disallow: [], crawlDelaySec: null };
  try {
    await assertPublicUrl(new URL(origin), o.skipDnsCheck);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), o.timeoutMs);
    try {
      const res = await o.fetchImpl(`${origin}/robots.txt`, { signal: ctrl.signal, redirect: "manual", headers: { "User-Agent": o.userAgent } });
      // RFC 9309: 4xx means "no rules"; 5xx or network failure means "assume disallowed".
      if (res.status >= 500) return { allow: [], disallow: ["/"], crawlDelaySec: null };
      if (!res.ok) return { allow: [], disallow: [], crawlDelaySec: null };
      return parseRobots((await readLimited(res, 200_000)).text, o.userAgent);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { allow: [], disallow: ["/"], crawlDelaySec: null, unreachable: true };
  }
}

function merge(facts: SiteFacts, page: PageFacts, url: string) {
  facts.pagesRead.push(url);
  if (!facts.name && page.name) facts.name = { value: page.name, url };
  if (!facts.description && page.description) facts.description = { value: page.description, url };
  if (!facts.address && page.address) facts.address = { value: page.address, url };
  if (!facts.location && page.location) facts.location = { value: page.location, url };
  for (const e of page.emails) if (!facts.emails.some((x) => x.value === e)) facts.emails.push({ value: e, url });
  for (const p of page.phones) if (!facts.phones.some((x) => x.value === p)) facts.phones.push({ value: p, url });
}

/** Contact pages first: they hold the form and the e-mail; about pages only if there is room. */
const isContactPath = (url: string) => /iletisim|ileti%C5%9Fim|contact|ulasin|ula%C5%9F/i.test(new URL(url).pathname);

/**
 * Reads a company website. When https does not answer at all, http is tried once, so sites
 * without a secure connection are found instead of being reported as unreachable.
 */
export async function crawlSite(website: string, options: CrawlOptions = {}): Promise<CrawlResult> {
  if (/^(https?:\/\/)?[^/]+\./i.test(website) && !isOwnWebsite(website)) return { ok: false, reason: "Sosyal medya ya da pazar yeri sayfası; firmanın kendi sitesi değil.", requests: 0 };
  const first = await crawlOnce(website, options);
  if (first.ok || !first.unreachable || /^http:/i.test(website)) return first;
  const second = await crawlOnce(`http://${website.replace(/^https:\/\//i, "")}`, options);
  return second.ok ? { ...second, requests: first.requests + second.requests } : { ok: false, reason: first.reason, requests: first.requests + second.requests };
}

/** Reads the home page and up to `maxPages - 1` contact/about pages of a company website. */
async function crawlOnce(website: string, options: CrawlOptions): Promise<CrawlResult & { unreachable?: boolean }> {
  const o = {
    fetchImpl: options.fetchImpl ?? ((url, init) => fetch(url, init)),
    userAgent: options.userAgent ?? process.env.WEBSITE_USER_AGENT ?? DEFAULT_USER_AGENT,
    timeoutMs: options.timeoutMs ?? 8000,
    maxBytes: options.maxBytes ?? 1_000_000,
    maxPages: options.maxPages ?? 3,
    delayMs: options.delayMs ?? 500,
    sleep: options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))),
    skipDnsCheck: options.skipDnsCheck ?? false,
    clock: options.clock ?? (() => performance.now()),
  };
  let start: URL;
  try {
    start = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  } catch {
    return { ok: false, reason: "Geçersiz web sitesi adresi.", requests: 0 };
  }
  const site = hostOf(start.href)!;
  const robots = await loadRobots(start.origin, o);
  let requests = isSampleHost(start.hostname) ? 0 : 1;
  const delay = Math.max(o.delayMs, Math.min((robots.crawlDelaySec ?? 0) * 1000, 10_000));
  if (robots.unreachable) return { ok: false, reason: "Web sitesine ulaşılamadı.", requests, unreachable: true };
  if (!isAllowed(robots, start.pathname || "/")) return { ok: false, reason: "robots.txt bu sitenin okunmasına izin vermiyor.", requests };

  const facts: SiteFacts = { name: null, description: null, address: null, location: null, emails: [], phones: [], pagesRead: [] };
  const startedAt = o.clock();
  const home = await fetchPage(start.href, site, o);
  const responseMs = isSampleHost(start.hostname) ? sampleResponseMs(start) : o.clock() - startedAt;
  requests++;
  if (!home) return { ok: false, reason: "Web sitesine ulaşılamadı.", requests };
  const homeFacts = extractPageFacts(home.html, home.url);
  merge(facts, homeFacts, home.url);
  const audits: PageAudit[] = [auditPage(home.html, home.truncated)];
  let missedPages = false;

  const links = [...homeFacts.contactLinks].sort((a, b) => Number(isContactPath(b)) - Number(isContactPath(a)));
  for (const link of links.slice(0, o.maxPages - 1)) {
    const path = new URL(link).pathname;
    if (!isAllowed(robots, path)) {
      if (isContactPath(link)) missedPages = true;
      continue;
    }
    await o.sleep(delay);
    const page = await fetchPage(link, site, o);
    requests++;
    if (page) {
      merge(facts, extractPageFacts(page.html, page.url), page.url);
      audits.push(auditPage(page.html, page.truncated));
    } else if (isContactPath(link)) missedPages = true;
  }
  const audit = combineAudits(audits, { https: home.url.startsWith("https:"), responseMs, missedPages });
  return { ok: true, facts, audit, requests };
}
