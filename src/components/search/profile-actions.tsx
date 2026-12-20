"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { deleteSearchProfileAction, duplicateSearchProfileAction } from "@/modules/search/actions";

const initial: FormState = {};

function Message({ state }: { state: FormState }) {
  if (state.error) return <p className="text-xs font-medium text-[#b42318]">{state.error}</p>;
  if (state.success) return <p className="text-xs font-medium text-brand-700" role="status">{state.success}</p>;
  return null;
}

export function DuplicateProfileButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(duplicateSearchProfileAction, initial);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" disabled={pending}>
        {pending ? "Kopyalanıyor…" : "Kopyala"}
      </Button>
      <Message state={state} />
    </form>
  );
}

export function DeleteProfileButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteSearchProfileAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`“${name}” araması silinsin mi? Bu işlem geri alınamaz.`)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="danger" disabled={pending}>
        Sil
      </Button>
      <Message state={state} />
    </form>
  );
}
