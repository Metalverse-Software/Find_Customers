import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function Forbidden() {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-start gap-4 px-6 py-24">
      <p className="text-sm font-semibold text-brand-700">403</p>
      <h1 className="font-display text-3xl font-bold">Bu sayfaya erişim yetkiniz yok</h1>
      <p className="text-muted">Rolünüz bu bölümü görmeye izin vermiyor. Erişim gerekiyorsa çalışma alanı yöneticinizle görüşün.</p>
      <Link href="/panel" className={buttonClass("primary")}>Panele dön</Link>
    </main>
  );
}
