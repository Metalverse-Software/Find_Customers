import type { Metadata } from "next";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata: Metadata = { title: "Kayıtlı Aramalar" };

export default function Page() {
  return <ComingSoon href="/kayitli-aramalar" />;
}
