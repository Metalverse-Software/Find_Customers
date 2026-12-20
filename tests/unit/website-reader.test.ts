import { describe, expect, it } from "vitest";
import { assertPublicUrl, crawlSite, type FetchLike } from "@/modules/providers/website/crawler";
import { extractPageFacts, isRoleEmail, locationFromText, normalizeTrPhone } from "@/modules/providers/website/extract";
import { isAllowed, parseRobots } from "@/modules/providers/website/robots";

describe("robots.txt", () => {
  const txt = `User-agent: *\nDisallow: /admin\nAllow: /admin/iletisim\nDisallow: /*.pdf$\nCrawl-delay: 2\n\nUser-agent: KotuBot\nDisallow: /`;
  it("en uzun kuralı uygular, Allow eşitlikte kazanır", () => {
    const r = parseRobots(txt, "MusteriBulucuBot/1.0");
    expect(isAllowed(r, "/")).toBe(true);
    expect(isAllowed(r, "/admin/panel")).toBe(false);
    expect(isAllowed(r, "/admin/iletisim")).toBe(true);
    expect(isAllowed(r, "/katalog.pdf")).toBe(false);
    expect(isAllowed(r, "/katalog.pdf?x=1")).toBe(true);
    expect(r.crawlDelaySec).toBe(2);
  });
  it("kendi adımıza özel grubu seçer", () => {
    expect(isAllowed(parseRobots(txt, "KotuBot/2"), "/")).toBe(false);
    expect(isAllowed(parseRobots("", "x"), "/her-yer")).toBe(true);
  });
});

describe("sayfadan iletişim bilgisi çıkarma", () => {
  const html = `<html><head><title>Anadolu Lojistik | Ana Sayfa</title>
    <meta name="description" content="Anadolu&#39;nun lojistik ortağı.">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Anadolu Lojistik A.Ş.","telephone":"+90 (212) 555 12 34","address":{"streetAddress":"Büyükdere Cad. No:1","addressLocality":"Şişli","addressRegion":"İstanbul"}}</script>
    </head><body>
    <a href="/iletisim">İletişim</a> <a href="https://www.anadolu.com.tr/hakkimizda">Hakkımızda</a> <a href="https://baska.com/iletisim">Başka</a>
    <p>E-posta: <a href="mailto:info@anadolu.com.tr">info@anadolu.com.tr</a>, satis [at] anadolu.com.tr, ahmet.yilmaz@anadolu.com.tr, destek@gmail.com</p>
    <p>Tel: 0 (216) 444 55 66 · Çağrı merkezi: 444 1 234 · Fax: 0212 000 00 00</p>
    </body></html>`;
  const f = extractPageFacts(html, "https://www.anadolu.com.tr/");

  it("JSON-LD adını, adresini ve il/ilçeyi alır", () => {
    expect(f.name).toBe("Anadolu Lojistik A.Ş.");
    expect(f.address).toBe("Büyükdere Cad. No:1, Şişli, İstanbul");
    expect(f.location).toEqual({ cityCode: "34", district: "Şişli" });
    expect(f.description).toBe("Anadolu'nun lojistik ortağı.");
  });
  it("yalnızca firmanın kendi alan adındaki kurumsal e-postaları alır (kişisel adresleri almaz)", () => {
    expect(f.emails.sort()).toEqual(["info@anadolu.com.tr", "satis@anadolu.com.tr"]);
  });
  it("Türk telefon numaralarını biçimlendirir, yer tutucuları atar", () => {
    expect(f.phones).toEqual(expect.arrayContaining(["+90 212 555 12 34", "+90 216 444 55 66", "444 1 234"]));
    expect(f.phones.some((p) => p.includes("000 00 00"))).toBe(false);
  });
  it("aynı sitedeki iletişim/hakkımızda bağlantılarını bulur", () => {
    expect(f.contactLinks).toEqual(["https://www.anadolu.com.tr/iletisim", "https://www.anadolu.com.tr/hakkimizda"]);
  });
  it("yardımcılar", () => {
    expect(normalizeTrPhone("+90 532 111 22 33")).toBe("+90 532 111 22 33");
    expect(normalizeTrPhone("12345")).toBeNull();
    expect(normalizeTrPhone("+90 000 000 01 13")).toBeNull();
    expect(normalizeTrPhone("+90 000 000 01 13", true)).toBe("+90 000 000 01 13");
    expect(isRoleEmail("info@x.com")).toBe(true);
    expect(isRoleEmail("satis2@x.com")).toBe(true);
    expect(isRoleEmail("mehmet.kaya@x.com")).toBe(false);
    expect(locationFromText("Kızılay Mah., Çankaya / ANKARA")).toEqual({ cityCode: "06", district: "Çankaya" });
    expect(locationFromText("Bir yer")).toBeNull();
  });
});

describe("site okuyucu", () => {
  const pages: Record<string, { status?: number; body?: string; type?: string; location?: string }> = {
    "https://firma.com.tr/robots.txt": { body: "User-agent: *\nDisallow: /gizli" },
    "https://firma.com.tr/": { body: `<title>Firma</title><a href="/iletisim">İletişim</a><a href="/gizli/iletisim">x</a>` },
    "https://firma.com.tr/iletisim": { body: `<a href="mailto:info@firma.com.tr">x</a><a href="tel:+902125551234">t</a>` },
    "https://yonlenen.com.tr/robots.txt": { status: 404 },
    "https://yonlenen.com.tr/": { status: 302, location: "https://kotu-site.com/" },
    "https://kapali.com.tr/robots.txt": { body: "User-agent: *\nDisallow: /" },
    "https://hatali.com.tr/robots.txt": { status: 503 },
  };
  const calls: string[] = [];
  const fetchImpl: FetchLike = async (url) => {
    calls.push(url);
    const p = pages[url];
    if (!p) return new Response("yok", { status: 404 });
    return new Response(p.body ?? "", { status: p.status ?? 200, headers: { "content-type": p.type ?? "text/html", ...(p.location ? { location: p.location } : {}) } });
  };
  const opts = { fetchImpl, skipDnsCheck: true, sleep: async () => {} };

  it("ana sayfa + izinli iletişim sayfasını okur, robots.txt'nin yasakladığını okumaz", async () => {
    const r = await crawlSite("https://firma.com.tr", opts);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.facts.emails).toEqual([{ value: "info@firma.com.tr", url: "https://firma.com.tr/iletisim" }]);
    expect(r.facts.phones[0].value).toBe("+90 212 555 12 34");
    expect(calls).not.toContain("https://firma.com.tr/gizli/iletisim");
  });
  it("başka siteye yönlendirmeyi izlemez", async () => {
    const r = await crawlSite("https://yonlenen.com.tr", opts);
    expect(r).toMatchObject({ ok: false, reason: "Web sitesine ulaşılamadı." });
    expect(calls).not.toContain("https://kotu-site.com/");
  });
  it("robots.txt tümüyle yasaklıyorsa ya da 5xx dönüyorsa okumaz", async () => {
    expect(await crawlSite("https://kapali.com.tr", opts)).toMatchObject({ ok: false, reason: expect.stringContaining("robots.txt") });
    expect(await crawlSite("https://hatali.com.tr", opts)).toMatchObject({ ok: false });
  });
  it("özel ağ ve yerel adresleri reddeder", async () => {
    for (const u of ["http://127.0.0.1/", "http://192.168.1.10/", "http://localhost/", "ftp://firma.com.tr/", "http://10.0.0.5:8080/", "http://[::1]/"]) {
      await expect(assertPublicUrl(new URL(u), true)).rejects.toThrow();
    }
    await expect(assertPublicUrl(new URL("https://8.8.8.8/"), true)).resolves.toBeUndefined();
  });
  it("örnek (.example) siteleri ağa çıkmadan okur", async () => {
    const before = calls.length;
    const r = await crawlSite("https://ornek-012-s0-il34-d3.example/", opts);
    expect(calls.length).toBe(before);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.facts.name?.value).toMatch(/^Örnek /);
    expect(r.facts.emails.map((e) => e.value)).toContain("info@ornek-012-s0-il34-d3.example");
    expect(r.facts.emails.some((e) => e.value.startsWith("ayse."))).toBe(false);
    expect(r.facts.location?.value.cityCode).toBe("34");
  });
});
