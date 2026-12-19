import type { Metadata } from "next";
import { SignInForm } from "@/components/forms/auth-forms";

export const metadata: Metadata = { title: "Giriş yap" };

export default async function SignInPage({ searchParams }: PageProps<"/giris">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const notice = sp.sifre === "yenilendi" ? "Şifreniz yenilendi. Yeni şifrenizle giriş yapabilirsiniz." : undefined;
  return <SignInForm next={next} notice={notice} />;
}
