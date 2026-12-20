// Built-in pages for sample (.example) websites, so the website reader can be shown and
// tested without the network. Every value is clearly fake.
import { provinceByCode } from "@/data/locations";
import { parseSampleHost, sampleName } from "../google/sample";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** HTML for a sample site URL, or null when the sample site is "unreachable". */
export function sampleSiteHtml(url: URL): string | null {
  const spec = parseSampleHost(url.hostname);
  if (!spec) return null;
  if (spec.n % 10 === 9) return null; // some sites are down
  const name = sampleName(spec);
  const province = provinceByCode(spec.cityCode);
  const district = province?.districts[spec.district] ?? "";
  const n = String(spec.n).padStart(3, "0");
  const host = url.hostname;
  const phone = `+90 000 000 ${n.slice(0, 2)} ${n.slice(1)}`;
  const hasContactPage = spec.n % 7 !== 3;
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name,
    telephone: phone,
    address: { "@type": "PostalAddress", streetAddress: `Örnek Mah. Deneme Sk. No:${(spec.n % 90) + 1}`, addressLocality: district, addressRegion: province?.name },
  };
  const head = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${esc(name)} | Örnek site</title><meta name="description" content="${esc(`${name} için örnek tanıtım metni. Bu site gerçek değildir.`)}"><script type="application/ld+json">${JSON.stringify(jsonLd)}</script></head>`;

  if (path === "/") {
    return `${head}<body><header><a href="/">${esc(name)}</a> <a href="/hakkimizda">Hakkımızda</a>${hasContactPage ? ' <a href="/iletisim">İletişim</a>' : ""}</header><main><h1>${esc(name)}</h1><p>Örnek tanıtım metni.</p><p>Tel: <a href="tel:${phone.replace(/\s/g, "")}">${phone}</a></p></main></body></html>`;
  }
  if (path === "/iletisim" && hasContactPage) {
    const emails = [`info@${host}`, spec.n % 3 === 0 ? `satis@${host}` : null, `ayse.ornek@${host}`, "kisisel.ornek@gmail.example"].filter(Boolean);
    return `${head}<body><main><h1>İletişim</h1><address>Adres: Örnek Mah. Deneme Sk. No:${(spec.n % 90) + 1}, ${esc(district)} / ${esc(province?.name ?? "")}</address>${emails.map((e) => `<p><a href="mailto:${e}">${e}</a></p>`).join("")}<p>Telefon: <a href="tel:${phone.replace(/\s/g, "")}">${phone}</a></p></main></body></html>`;
  }
  if (path === "/hakkimizda") {
    return `${head}<body><main><h1>Hakkımızda</h1><p>${esc(name)} örnek bir firmadır.</p></main></body></html>`;
  }
  return null;
}
