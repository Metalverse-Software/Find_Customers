"use client";

import { useActionState, useEffect, useRef } from "react";
import { FieldError, FormMessage } from "@/components/forms/form-message";
import { Button, Field, Input } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { createListAction, deleteListAction, deleteTagAction } from "@/modules/leads/actions";

const initial: FormState = {};

export function CreateListForm() {
  const [state, action, pending] = useActionState(createListAction, initial);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);
  const v = state.success ? undefined : state.values;
  return (
    <form ref={ref} action={action} className="flex flex-col gap-4" noValidate>
      <FormMessage state={state} />
      <Field label="Liste adı" htmlFor="list-name">
        <Input
          id="list-name"
          name="name"
          required
          maxLength={80}
          defaultValue={v?.name}
          key={`n-${v?.name ?? ""}`}
          placeholder="ör. İstanbul lojistik – Ocak kampanyası"
          aria-invalid={Boolean(state.fieldErrors?.name)}
          aria-describedby={state.fieldErrors?.name ? "name-error" : undefined}
        />
        <FieldError state={state} name="name" />
      </Field>
      <Field label="Açıklama (isteğe bağlı)" htmlFor="list-description">
        <Input id="list-description" name="description" maxLength={300} defaultValue={v?.description} key={`d-${v?.description ?? ""}`} />
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Oluşturuluyor…" : "Liste oluştur"}
      </Button>
    </form>
  );
}

export function DeleteListButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteListAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`“${name}” listesi silinsin mi? Listedeki firmalar silinmez.`)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="listId" value={id} />
      <Button type="submit" variant="danger" disabled={pending}>
        Sil
      </Button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}

export function DeleteTagButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(deleteTagAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`“${name}” etiketi tüm firmalardan kaldırılıp silinsin mi?`)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="tagId" value={id} />
      <button type="submit" disabled={pending} className="text-xs font-semibold text-muted hover:text-[#b42318]" aria-label={`“${name}” etiketini sil`}>
        Sil
      </button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}
