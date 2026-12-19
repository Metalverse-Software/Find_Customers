import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-lg flex-col items-start gap-4 px-6 py-24">
      <p className="text-sm font-semibold text-brand-700">404</p>
      <h1 className="font-display text-3xl font-bold">Sayfa bulunamadı</h1>
      <p className="text-muted">Aradığınız sayfa taşınmış ya da hiç var olmamış olabilir.</p>
      <Link href="/panel" className={buttonClass("primary")}>Panele dön</Link>
    </main>
  );
}
