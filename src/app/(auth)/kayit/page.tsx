import type { Metadata } from "next";
import { SignUpForm } from "@/components/forms/auth-forms";
import { safeNextPath } from "@/modules/workspace/rules";

export const metadata: Metadata = { title: "Hesap oluştur" };

export default async function SignUpPage({ searchParams }: PageProps<"/kayit">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? safeNextPath(sp.next) : undefined;
  return <SignUpForm next={next === "/panel" ? undefined : next} />;
}
