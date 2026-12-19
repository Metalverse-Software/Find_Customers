import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/forms/auth-forms";
import { Alert } from "@/components/ui";

export const metadata: Metadata = { title: "Şifre sıfırla" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/sifre-sifirla">) {
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  if (!token || sp.error) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-bold">Bağlantı geçersiz</h1>
        <Alert tone="error">Şifre sıfırlama bağlantısının süresi dolmuş veya bağlantı hatalı.</Alert>
        <Link href="/sifremi-unuttum" className="text-sm font-semibold text-brand-700">Yeni bağlantı iste</Link>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}
