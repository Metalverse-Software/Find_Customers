"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button, Input, Select } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import {
  addNoteAction,
  addTagAction,
  addToListAction,
  deleteNoteAction,
  removeFromListAction,
  removeTagAction,
  setCompanyStatusAction,
} from "@/modules/leads/actions";
import { COMPANY_STATUSES, STATUS_LABELS } from "@/modules/leads/status";

const initial: FormState = {};

function Message({ state }: { state: FormState }) {
  if (state.error)
    return (
      <p role="alert" className="text-xs font-medium text-[#b42318]">
        {state.error}
      </p>
    );
  if (state.success)
    return (
      <p role="status" className="text-xs font-medium text-brand-700">
        {state.success}
      </p>
    );
  return null;
}

/** Clears a text field after a successful submit (React keeps uncontrolled values otherwise reset). */
function useResetOnSuccess(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) ref.current?.reset();
  }, [state]);
  return ref;
}

export function StatusForm({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState(setCompanyStatusAction, initial);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="status" className="text-sm font-semibold text-[#344054]">
        Durum
      </label>
      <div className="flex gap-2">
        <Select id="status" name="status" defaultValue={status} key={status} className="flex-1">
          {COMPANY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending}>
          Kaydet
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}

export function TagForm({ id, suggestions }: { id: string; suggestions: string[] }) {
  const [state, action, pending] = useActionState(addTagAction, initial);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <Input name="name" placeholder="Etiket ekle" aria-label="Etiket adı" maxLength={40} list="tag-suggestions" className="flex-1" />
        <datalist id="tag-suggestions">
          {suggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <Button type="submit" disabled={pending}>
          Ekle
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}

export function RemoveTagButton({ id, tagId, name }: { id: string; tagId: string; name: string }) {
  const [, action, pending] = useActionState(removeTagAction, initial);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="tagId" value={tagId} />
      <button
        type="submit"
        disabled={pending}
        className="ml-1 rounded px-1 text-muted hover:bg-white hover:text-[#b42318]"
        aria-label={`“${name}” etiketini kaldır`}
      >
        ×
      </button>
    </form>
  );
}

export function ListForm({ id, lists }: { id: string; lists: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(addToListAction, initial);
  if (!lists.length) return <p className="text-sm text-muted">Bu firmayı ekleyebileceğiniz başka liste yok. Listeler sayfasından yeni liste oluşturabilirsiniz.</p>;
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex gap-2">
        <Select name="listId" defaultValue="" aria-label="Liste" className="flex-1">
          <option value="" disabled>
            Liste seçin
          </option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </Select>
        <Button type="submit" disabled={pending}>
          Ekle
        </Button>
      </div>
      <Message state={state} />
    </form>
  );
}

export function RemoveFromListButton({ id, listId, name }: { id: string; listId: string; name: string }) {
  const [, action, pending] = useActionState(removeFromListAction, initial);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="listId" value={listId} />
      <button type="submit" disabled={pending} className="text-xs font-semibold text-muted hover:text-[#b42318]" aria-label={`“${name}” listesinden çıkar`}>
        Çıkar
      </button>
    </form>
  );
}

export function NoteForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(addNoteAction, initial);
  const ref = useResetOnSuccess(state);
  return (
    <form ref={ref} action={action} className="flex flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="note-body" className="sr-only">
        Not
      </label>
      <textarea
        id="note-body"
        name="body"
        rows={3}
        maxLength={2000}
        defaultValue={state.error ? state.values?.body : undefined}
        placeholder="Görüşme notu, sonraki adım… (yalnızca bu çalışma alanının üyeleri görür)"
        className="w-full rounded-lg border border-[#d0d5dd] px-3 py-2 text-sm"
      />
      <div className="flex items-center justify-between gap-2">
        <Message state={state} />
        <Button type="submit" disabled={pending} className="ml-auto">
          Not ekle
        </Button>
      </div>
    </form>
  );
}

export function DeleteNoteButton({ id, noteId }: { id: string; noteId: string }) {
  const [state, action, pending] = useActionState(deleteNoteAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Bu not silinsin mi?")) e.preventDefault();
      }}
      className="flex flex-col items-end"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="noteId" value={noteId} />
      <button type="submit" disabled={pending} className="text-xs font-semibold text-muted hover:text-[#b42318]">
        Sil
      </button>
      <Message state={state} />
    </form>
  );
}
