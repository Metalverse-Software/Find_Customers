import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource/space-grotesk/600.css";
import "@fontsource/space-grotesk/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Müşteri Bulucu", template: "%s · Müşteri Bulucu" },
  description: "Kriterlerinize göre potansiyel kurumsal müşterileri bulun, puanlayın ve dışa aktarın.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
