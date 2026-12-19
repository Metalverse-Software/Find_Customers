import type { Metadata } from "next";
import Link from "next/link";
import { WorkspaceNameForm } from "@/components/forms/workspace-forms";
import { CenteredShell } from "@/components/shell/centered";
import { requireUser } from "@/modules/workspace/context";
import { listMemberships } from "@/modules/workspace/queries";

export const metadata: Metadata = { title: "Çalışma alanı oluştur" };

export default async function CreateWorkspacePage() {
  const user = await requireUser();
  const hasWorkspace = (await listMemberships(user.id)).length > 0;
  return (
    <CenteredShell>
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-bold">Çalışma alanı oluştur</h1>
        <p className="text-sm text-muted">
          {hasWorkspace
            ? "Ayrı bir ekip veya müşteri için yeni bir çalışma alanı açabilirsiniz. Verileri diğer alanlardan tamamen ayrı tutulur."
            : "Henüz bir çalışma alanına üye değilsiniz. Kendi alanınızı oluşturun ya da size gönderilen davet bağlantısını açın."}
        </p>
        <WorkspaceNameForm mode="create" />
        {hasWorkspace ? (
          <Link href="/panel" className="text-sm font-semibold text-brand-700">
            Panele dön
          </Link>
        ) : null}
      </div>
    </CenteredShell>
  );
}
