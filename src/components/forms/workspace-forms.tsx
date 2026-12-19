"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import {
  acceptInvitationAction,
  cancelInvitationAction,
  changeMemberRoleAction,
  createWorkspaceAction,
  inviteMemberAction,
  removeMemberAction,
  updateWorkspaceAction,
  type InviteState,
} from "@/modules/workspace/actions";
import { FieldError, FormMessage } from "./form-message";

const initial: FormState = {};
type RoleOption = { value: string; label: string };

export function WorkspaceNameForm({ mode, defaultValue }: { mode: "create" | "update"; defaultValue?: string }) {
  const [state, action, pending] = useActionState(mode === "create" ? createWorkspaceAction : updateWorkspaceAction, initial);
  const invalid = Boolean(state.fieldErrors?.name);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">Çalışma alanı adı</Label>
        <Input
          id="name"
          name="name"
          required
          defaultValue={state.values?.name ?? defaultValue}
          placeholder="Örn. Metalverse Satış Ekibi"
          aria-invalid={invalid}
          aria-describedby={invalid ? "name-error" : undefined}
        />
        <FieldError state={state} name="name" />
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Kaydediliyor…" : mode === "create" ? "Çalışma alanı oluştur" : "Kaydet"}
        </Button>
      </div>
    </form>
  );
}

export function InviteForm({ roles }: { roles: RoleOption[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteMemberAction, {});
  const invalid = Boolean(state.fieldErrors?.email);
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-60 flex-1 flex-col gap-1.5">
          <Label htmlFor="invite-email">E-posta adresi</Label>
          <Input
            id="invite-email"
            name="email"
            type="email"
            required
            autoComplete="off"
            defaultValue={state.values?.email}
            placeholder="ad.soyad@firma.com.tr"
            aria-invalid={invalid}
            aria-describedby={invalid ? "email-error" : undefined}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="invite-role">Rol</Label>
          <Select id="invite-role" name="role" defaultValue={roles.at(-1)?.value}>
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Gönderiliyor…" : "Davet et"}
        </Button>
      </div>
      <FieldError state={state} name="email" />
      <FormMessage state={state} />
      {state.inviteLink ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="invite-link">Davet bağlantısı (7 gün geçerli)</Label>
          <Input id="invite-link" readOnly value={state.inviteLink} onFocus={(e) => e.currentTarget.select()} />
        </div>
      ) : null}
    </form>
  );
}

export function MemberRoleForm({ memberId, role, roles, disabled }: { memberId: string; role: string; roles: RoleOption[]; disabled?: boolean }) {
  const [state, action, pending] = useActionState(changeMemberRoleAction, initial);
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="memberId" value={memberId} />
      <div className="flex items-center gap-2">
        <Select
          name="role"
          aria-label="Rol"
          defaultValue={role}
          disabled={disabled || pending}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
        >
          {roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </Select>
      </div>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
      {state.success ? <p className="text-xs font-medium text-brand-700">{state.success}</p> : null}
    </form>
  );
}

export function RemoveMemberForm({ memberId, name }: { memberId: string; name: string }) {
  const [state, action, pending] = useActionState(removeMemberAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`${name} çalışma alanından çıkarılsın mı?`)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="memberId" value={memberId} />
      <Button type="submit" variant="danger" disabled={pending}>
        Çıkar
      </Button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}

export function CancelInvitationForm({ invitationId }: { invitationId: string }) {
  const [state, action, pending] = useActionState(cancelInvitationAction, initial);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="ghost" disabled={pending}>
        İptal et
      </Button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}

export function AcceptInvitationForm({ invitationId }: { invitationId: string }) {
  const [state, action, pending] = useActionState(acceptInvitationAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="invitationId" value={invitationId} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Katılıyorsunuz…" : "Daveti kabul et"}
      </Button>
    </form>
  );
}
