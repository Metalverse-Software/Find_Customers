import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Aydınlatma Metni" };

// Public page (no sign-in). Template only: the values come from env so each installation can
// fill in its own details; empty ones are shown as [placeholders] to be completed.
function v(name: string, placeholder: string): string {
  return process.env[name]?.trim() || `[${placeholder}]`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <div className="flex flex-col gap-2 text-sm leading-relaxed text-[#344054]">{children}</div>
    </section>
  );
}

export default async function PrivacyPage() {
  // Read the env at request time (Docker sets it at runtime, not at build time).
  await connection();
  const controller = v("PRIVACY_CONTROLLER_NAME", "Şirket unvanı");
  const address = v("PRIVACY_CONTROLLER_ADDRESS", "Şirket adresi");
  const email = v("PRIVACY_CONTACT_EMAIL", "kvkk@alanadiniz.com");
  const kep = v("PRIVACY_KEP_ADDRESS", "KEP adresi");
  const filled = Boolean(process.env.PRIVACY_CONTROLLER_NAME);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12">
      <Link href="/" className="flex items-center gap-2.5 self-start">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Icon name="search" strokeWidth={2.2} />
        </span>
        <span className="font-display text-xl font-bold">Müşteri Bulucu</span>
      </Link>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[28px] font-bold tracking-tight">Kişisel Verilerin İşlenmesine İlişkin Aydınlatma Metni</h1>
        <p className="text-sm text-muted">6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) madde 10 kapsamında</p>
      </div>
      {!filled ? (
        <div role="note" className="rounded-lg border border-[#fedf89] bg-[#fffaeb] px-4 py-3 text-sm text-[#7a2e0e]">
          Bu metin bir <strong>şablondur</strong>. Köşeli parantez içindeki bilgileri doldurun ve yayına almadan önce bir hukukçuya kontrol ettirin.
        </div>
      ) : null}

      <Section title="1. Veri sorumlusu">
        <p>
          Kişisel verileriniz, veri sorumlusu sıfatıyla {controller} ({address}) tarafından aşağıda açıklanan kapsamda işlenmektedir.
        </p>
      </Section>
      <Section title="2. İşlenen veriler ve kaynakları">
        <p>
          Firmaların herkese açık olarak yayımladığı kurumsal bilgiler işlenir: firma adı, faaliyet alanı, adres, il/ilçe, web sitesi, kurumsal telefon numarası ve
          info@, satis@ gibi kurumsal (role dayalı) e-posta adresleri. Kişiye ait görünen e-posta adresleri (ör. ad.soyad@) toplanmaz.
        </p>
        <p>
          Kaynaklar: firmanın kendi web sitesi, Google Haritalar gibi herkese açık işletme rehberleri (yalnızca firmayı bulmak için) ve kullanıcılarımızın
          yüklediği iş listeleri. Her bilginin hangi kaynaktan ve ne zaman alındığı kayıt altında tutulur.
        </p>
      </Section>
      <Section title="3. İşleme amaçları ve hukuki sebep">
        <p>
          Veriler; potansiyel iş ortaklarının ve müşterilerin belirlenmesi, iş geliştirme ve kurumsal iletişim amaçlarıyla, KVKK madde 5/2-(f) uyarınca veri
          sorumlusunun meşru menfaati ve madde 5/2-(d) uyarınca ilgili kişi tarafından alenileştirilmiş olması hukuki sebeplerine dayanılarak işlenir.
        </p>
        <p>
          Ticari elektronik ileti gönderimi 6563 sayılı Kanun ve İleti Yönetim Sistemi (İYS) kurallarına tabidir; ret bildiriminde bulunan alıcılara ileti
          gönderilmez.
        </p>
      </Section>
      <Section title="4. Aktarım">
        <p>
          Veriler yurt içinde barındırılan sunucularda saklanır. Barındırma ve e-posta hizmeti sağlayıcıları dışında üçüncü kişilere aktarılmaz; kanunen yetkili
          kurumların talebi saklıdır. [Yurt dışında hizmet alınıyorsa sağlayıcıları ve KVKK m.9 dayanağını buraya ekleyin.]
        </p>
      </Section>
      <Section title="5. Saklama süresi">
        <p>
          Kriterlere uymayan kayıtlar en geç 90 gün, arama günlükleri 180 gün içinde silinir. Firma kayıtları iş ilişkisi değerlendirmesi süresince saklanır ve
          talep halinde derhal silinir. [Kuruluşunuzun saklama ve imha politikasına göre güncelleyin.]
        </p>
      </Section>
      <Section title="6. Haklarınız ve başvuru">
        <p>
          KVKK madde 11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi talep etme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme
          haklarına sahipsiniz.
        </p>
        <p>
          Başvurularınızı <strong>{email}</strong> adresine e-posta ile veya {kep} KEP adresine iletebilirsiniz. Silme veya itiraz talebinde firmanızın web sitesi,
          e-posta ya da telefonunu belirtmeniz yeterlidir; bu bilgiler engelleme listesine alınır ve tekrar toplanmaz. Başvurular en geç 30 gün içinde
          sonuçlandırılır.
        </p>
      </Section>
      <p className="text-xs text-muted">Son güncelleme: [tarih]</p>
    </main>
  );
}
