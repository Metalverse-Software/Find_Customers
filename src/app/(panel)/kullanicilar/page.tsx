import type { Metadata } from "next";
import { CancelInvitationForm, InviteForm, MemberRoleForm, RemoveMemberForm } from "@/components/forms/workspace-forms";
import { Badge, Card, PageHeader } from "@/components/ui";
import { formatDate } from "@/lib/tr/format";
import { ROLE_LABELS, assignableRoles, can, isRoleName } from "@/modules/auth/permissions";
import { requirePermission } from "@/modules/workspace/context";
import { listPendingInvitations, listWorkspaceMembers } from "@/modules/workspace/queries";

export const metadata: Metadata = { title: "Kullanıcılar ve Roller" };

const ROLE_HELP = [
  { role: "owner", text: "Her şey, faturalama ve sahiplik dahil." },
  { role: "admin", text: "Kullanıcılar, veri kaynakları ve ayarlar." },
  { role: "researcher", text: "Arama yapar, müşterileri düzenler ve dışa aktarır." },
  { role: "viewer", text: "Yalnızca görüntüler." },
] as const;

const roleLabel = (r: string | null) => (r && isRoleName(r) ? ROLE_LABELS[r] : (r ?? "—"));

export default async function MembersPage() {
  const ctx = await requirePermission("member", "update");
  const [members, invites] = await Promise.all([listWorkspaceMembers(ctx.workspace.id), listPendingInvitations(ctx.workspace.id)]);
  const assignable = assignableRoles(ctx.role).map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  const canInvite = can(ctx.role, "invitation", "create");
  const canRemove = can(ctx.role, "member", "delete");
  const canCancel = can(ctx.role, "invitation", "cancel");

  return (
    <>
      <PageHeader title="Kullanıcılar ve Roller" description={`${ctx.workspace.name} çalışma alanındaki üyeler ve yetkileri.`} />

      {canInvite ? (
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-bold">Kullanıcı davet et</h2>
          <InviteForm roles={assignable} />
        </Card>
      ) : null}

      <Card className="flex min-w-0 flex-col gap-4">
        <h2 className="font-display text-lg font-bold">Üyeler ({members.length})</h2>
        <div className="relative -mx-5 overflow-x-auto px-5">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs font-semibold text-muted uppercase">
            <tr className="border-b border-line">
              <th scope="col" className="py-2.5 pr-4">Ad Soyad</th>
              <th scope="col" className="py-2.5 pr-4">E-posta</th>
              <th scope="col" className="py-2.5 pr-4">Rol</th>
              <th scope="col" className="py-2.5 pr-4">Katılma</th>
              <th scope="col" className="py-2.5"><span className="sr-only">İşlemler</span></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const isSelf = m.memberId === ctx.memberId;
              const lockedOwner = m.role === "owner" && ctx.role !== "owner";
              return (
                <tr key={m.memberId} className="border-b border-line last:border-0 align-top">
                  <td className="py-3 pr-4 font-semibold">
                    {m.name} {isSelf ? <Badge tone="brand">Siz</Badge> : null}
                  </td>
                  <td className="py-3 pr-4 text-muted">{m.email}</td>
                  <td className="py-3 pr-4">
                    {isSelf || lockedOwner ? (
                      <Badge>{roleLabel(m.role)}</Badge>
                    ) : (
                      <MemberRoleForm memberId={m.memberId} role={m.role} roles={assignable} />
                    )}
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap text-muted">{formatDate(m.joinedAt)}</td>
                  <td className="py-3 text-right">
                    {canRemove && !isSelf && !lockedOwner ? <RemoveMemberForm memberId={m.memberId} name={m.name} /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="font-display text-lg font-bold">Bekleyen davetler ({invites.length})</h2>
        {invites.length === 0 ? (
          <p className="text-sm text-muted">Bekleyen davet yok.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex flex-col">
                  <span className="text-sm font-semibold">{i.email}</span>
                  <span className="text-sm text-muted">
                    {roleLabel(i.role)} · son geçerlilik {formatDate(i.expiresAt)}
                  </span>
                </div>
                {canCancel ? <CancelInvitationForm invitationId={i.id} /> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold">Roller ne yapabilir?</h2>
        <dl className="grid gap-3 sm:grid-cols-2">
          {ROLE_HELP.map((r) => (
            <div key={r.role} className="rounded-lg border border-line p-3">
              <dt className="text-sm font-semibold">{ROLE_LABELS[r.role]}</dt>
              <dd className="text-sm text-muted">{r.text}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}
