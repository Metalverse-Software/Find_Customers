/**
 * Social profiles, marketplaces and link pages are not a company's own website. Google and
 * uploaded lists often put them in the "website" field.
 */
const SHARED_HOSTS = [
  "instagram.com", "facebook.com", "fb.com", "fb.me", "twitter.com", "x.com", "youtube.com", "youtu.be", "tiktok.com", "linkedin.com", "pinterest.com",
  "linktr.ee", "wa.me", "whatsapp.com", "t.me", "telegram.me", "g.page", "goo.gl", "google.com", "business.site",
  "sahibinden.com", "trendyol.com", "hepsiburada.com", "n11.com", "yemeksepeti.com", "getir.com", "armut.com", "doktortakvimi.com",
];

/** True when the URL is the company's own site, false for social/marketplace pages or unusable URLs. */
export function isOwnWebsite(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
    return !SHARED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}
