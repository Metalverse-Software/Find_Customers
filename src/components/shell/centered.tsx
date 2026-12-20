import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

/** Centered card layout used by sign-in pages, invitations and workspace creation. */
export function CenteredShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4 py-12">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Icon name="search" strokeWidth={2.2} />
        </span>
        <span className="font-display text-xl font-bold">Müşteri Bulucu</span>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 shadow-sm">{children}</div>
      <a href="/gizlilik" className="text-xs text-muted hover:underline">
        KVKK aydınlatma metni
      </a>
    </main>
  );
}
