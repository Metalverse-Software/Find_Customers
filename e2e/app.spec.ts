import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

// One user journey, in order: sign up → upload a CSV list → search it → Turkish search →
// export → KVKK deletion request. Runs against a production build with the real worker.
test.describe.configure({ mode: "serial" });

let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
});

test.afterAll(async () => {
  await page.close();
});

test("kayıt olup panele girer; menü Türkçe", async () => {
  await page.goto("/kayit");
  await page.getByLabel("Ad soyad").fill("Ece Yılmaz");
  await page.getByLabel("E-posta").fill(`e2e.${Date.now()}@example.test`);
  await page.getByLabel("Şifre").fill("GüçlüŞifre123");
  await page.getByLabel("Çalışma alanı adı").fill("Uçtan Uca Deneme");
  await page.getByRole("button", { name: /Hesap oluştur|Kaydol|Kayıt ol/ }).click();
  await expect(page).toHaveURL(/\/panel/);
  const nav = page.getByRole("navigation").first();
  for (const label of ["Müşteri Bul", "Potansiyel Müşteriler", "CSV Listeleri", "Dışa Aktarımlar", "KVKK ve Saklama"]) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
  }
});

test("CSV listesi yüklenir; sütunlar Türkçe başlıklardan eşlenir", async () => {
  await page.goto("/csv-listeleri");
  await page.locator("input[type=file]").setInputFiles("e2e/fixtures/liste.csv");
  await expect(page.getByLabel("Firma Ünvanı sütunu")).toHaveValue("name");
  await expect(page.getByLabel("Şehir sütunu")).toHaveValue("city");
  await page.getByRole("button", { name: "Listeyi yükle" }).click();
  await expect(page.getByText("4 firma yüklendi.")).toBeVisible();
  await expect(page.getByText("Kişisel görünen 1 e-posta adresi KVKK gereği alınmadı.")).toBeVisible();
});

test("yalnızca CSV kaynağıyla İstanbul araması firmaları ekler", async () => {
  await page.goto("/musteri-bul");
  await page.getByRole("button", { name: /Konum/ }).first().click();
  const location = page.getByPlaceholder(/İl veya ilçe/).first();
  await location.fill("istanbul");
  await location.press("Enter");
  await page.getByRole("button", { name: /Veri kaynakları/ }).first().click();
  for (const name of ["DEMO kaynak", "Google Places", "Firma web siteleri"]) {
    const box = page.getByRole("checkbox", { name: new RegExp(name) });
    if (await box.isChecked()) await box.uncheck();
  }
  await page.getByRole("checkbox", { name: /CSV içe aktarma/ }).check();
  await page.getByRole("button", { name: /İncele ve kaydet/ }).first().click();
  await page.getByLabel("Arama adı").fill("CSV İstanbul");
  await page.getByRole("button", { name: "Kaydet ve aramayı başlat" }).click();
  await expect(page.getByText("Tamamlandı").first()).toBeVisible({ timeout: 30_000 });

  await page.goto("/musteriler?q=dogu");
  await expect(page.getByRole("link", { name: "Doğu Depoculuk" })).toBeVisible();
  await page.goto("/musteriler");
  await expect(page.getByRole("link", { name: "Kuzey Lojistik A.Ş." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ankara Taşıma" })).toHaveCount(0);
});

test("dışa aktarma onay ister ve Türkçe karakterli CSV indirir", async () => {
  await page.goto("/musteriler");
  await page.getByRole("main").getByRole("link", { name: "Dışa aktar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dışa Aktarımlar" })).toBeVisible();
  const ack = page.getByRole("checkbox", { name: /meşru iş geliştirme/ });
  await expect(ack).toHaveAttribute("required", "");
  await ack.check();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Dosyayı indir" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^musteriler-\d{8}-\d{4}\.csv$/);
  const bytes = await readFile((await download.path())!);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const text = bytes.toString("utf8");
  expect(text).toContain("Firma;Sektör;İl;İlçe");
  expect(text).toContain("Doğu Depoculuk");
  await page.reload();
  await expect(page.getByText("3 firma").first()).toBeVisible();
});

test("KVKK silme talebi firmayı siler ve engelleme listesine ekler", async () => {
  await page.goto("/musteriler");
  await page.getByRole("link", { name: "Kuzey Lojistik A.Ş." }).click();
  await page.getByRole("button", { name: "Veri silme / itiraz talebi" }).click();
  await page.getByRole("checkbox", { name: /kalıcı olarak silineceğini/ }).check();
  await page.getByRole("button", { name: "Sil ve engelle" }).click();
  await expect(page.getByText("Firma silindi ve iletişim bilgileri engelleme listesine eklendi.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Kuzey Lojistik A.Ş." })).toHaveCount(0);
  await page.goto("/kvkk");
  await expect(page.getByRole("cell", { name: "kuzeylojistik.com.tr", exact: true })).toBeVisible();
});

test("fırsat kriterleri seçilir; sonuçlarda fırsat puanı ve nedeni görünür", async () => {
  await page.goto("/musteri-bul");
  await page.getByRole("checkbox", { name: /Lojistik/ }).first().check();
  await page.getByRole("button", { name: /Konum/ }).first().click();
  const location = page.getByPlaceholder(/İl veya ilçe/).first();
  await location.fill("izmir");
  await location.press("Enter");
  await page.getByRole("button", { name: /Fırsat kriterleri/ }).first().click();
  await page.getByRole("button", { name: "Önerilenleri seç" }).click();
  await expect(page.getByText("6 kriter seçili")).toBeVisible();
  await page.getByLabel("Mobil uyumsuz site: nasıl kullanılsın").selectOption("required");
  await page.getByRole("button", { name: /Veri kaynakları/ }).first().click();
  for (const box of await page.getByRole("checkbox").all()) if (await box.isChecked()) await box.uncheck();
  await page.getByRole("checkbox", { name: /DEMO kaynak/ }).check();
  await page.getByRole("button", { name: /İncele ve kaydet/ }).first().click();
  await expect(page.getByText("Zorunlu fırsat kriterleri: mobil uyumsuz site.").first()).toBeVisible();
  await page.getByLabel("Arama adı").fill("Fırsat denemesi");
  await page.getByRole("button", { name: "Kaydet ve aramayı başlat" }).click();
  await expect(page.getByText("Uyarılarla tamamlandı").first()).toBeVisible({ timeout: 30_000 });

  await page.goto("/musteriler?sinyal=notMobile");
  const row = page.getByRole("row").nth(1);
  await expect(row).toContainText("mobil uyumsuz");
  await row.getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "Fırsat puanı" })).toBeVisible();
  await expect(page.getByText("Sayfada mobil görünüm ayarı yok")).toBeVisible();
});

test("sitesi olmayan işletmenin adı listede ve firma sayfasında canlı görünür", async () => {
  await page.goto("/musteri-bul");
  await page.getByRole("checkbox", { name: /Lojistik/ }).first().check();
  await page.getByRole("button", { name: /Konum/ }).first().click();
  const location = page.getByPlaceholder(/İl veya ilçe/).first();
  await location.fill("bursa");
  await location.press("Enter");
  await page.getByRole("button", { name: /Fırsat kriterleri/ }).first().click();
  await page.getByRole("checkbox", { name: /Sitesi hiç yok/ }).check();
  await page.getByLabel("Sitesi hiç yok: nasıl kullanılsın").selectOption("required");
  await page.getByRole("button", { name: /Veri kaynakları/ }).first().click();
  for (const box of await page.getByRole("checkbox").all()) if (await box.isChecked()) await box.uncheck();
  await page.getByRole("checkbox", { name: /Google Places/ }).check();
  await page.getByRole("button", { name: /İncele ve kaydet/ }).first().click();
  await page.getByLabel("Arama adı").fill("Sitesiz işletmeler");
  await page.getByRole("button", { name: "Kaydet ve aramayı başlat" }).click();
  await expect(page.getByText("Tamamlandı").first()).toBeVisible({ timeout: 30_000 });
  await page.goto("/musteriler?sinyal=noWebsite");
  const link = page.getByRole("row").nth(1).getByRole("link").first();
  await expect(link).toContainText(/Örnek .+Bursa.*Google Maps/);
  await expect(page.getByText("Web sitesi olmayan işletme")).toHaveCount(0);
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Örnek");
});

test("aydınlatma metni girişsiz açılır, panel sayfaları girişe yönlendirir", async ({ browser }) => {
  const anon = await browser.newPage();
  await anon.goto("/gizlilik");
  await expect(anon.getByRole("heading", { level: 1 })).toHaveText("Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni");
  await anon.goto("/kvkk");
  await expect(anon).toHaveURL(/\/giris\?next=%2Fkvkk/);
  await anon.close();
});
