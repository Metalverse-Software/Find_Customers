import { Icon } from "@/components/icons";
import { SidebarNav } from "@/components/shell/sidebar";
import { WorkspaceSwitcher } from "@/components/shell/workspace-switcher";
import { ROLE_LABELS, isRoleName } from "@/modules/auth/permissions";
import { signOutAction } from "@/modules/auth/actions";
import { getWorkspaceContext } from "@/modules/workspace/context";
import { navForRole } from "@/modules/workspace/navigation";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toLocaleUpperCase("tr-TR"))
    .join("");
}

export default async function PanelLayout({ children }: LayoutProps<"/">) {
  const ctx = await getWorkspaceContext();
  const roleLabel = isRoleName(ctx.role) ? ROLE_LABELS[ctx.role] : ctx.role;
  const current = { workspaceId: ctx.workspace.id, workspaceName: ctx.workspace.name };
  return (
    <div className="min-h-screen md:flex">
      <nav aria-label="Ana menü" className="flex w-full flex-col gap-5 border-b md:shrink-0 border-line bg-white px-3.5 py-5 md:min-h-screen md:w-64 md:border-r md:border-b-0">
        <div className="flex items-center gap-2.5 px-1.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Icon name="search" strokeWidth={2.2} />
          </span>
          <span className="font-display text-[17px] font-bold">Müşteri Bulucu</span>
        </div>
        <WorkspaceSwitcher current={current} options={ctx.memberships} />
        <SidebarNav items={navForRole(ctx.role)} />
      </nav>
      <div className="flex min-w-0 flex-col md:flex-1">
        <header className="flex flex-wrap items-center justify-end gap-3 border-b border-line bg-white px-6 py-3 md:px-8">
          <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-[13px] font-semibold text-white">
              {initials(ctx.user.name)}
            </span>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold">{ctx.user.name}</span>
              <span className="text-xs text-muted">{roleLabel}</span>
            </div>
          </div>
          <form action={signOutAction}>
            <button type="submit" className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[#344054] hover:bg-gray-100">
              <Icon name="logout" size={16} />
              Çıkış yap
            </button>
          </form>
        </header>
        <main className="mx-auto flex w-full min-w-0 max-w-[1240px] flex-col gap-6 px-6 py-7 md:px-8">{children}</main>
      </div>
    </div>
  );
}
