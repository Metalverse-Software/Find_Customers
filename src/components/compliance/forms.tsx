"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { FieldError, FormMessage } from "@/components/forms/form-message";
import { Button, Field, Input, Select } from "@/components/ui";
import { PROVINCES } from "@/data/locations";
import type { FormState } from "@/modules/auth/actions";
import { addSuppressionAction, eraseCompanyAction, removeSuppressionAction, saveRetentionAction } from "@/modules/compliance/actions";
import { KIND_LABELS, RETENTION_FIELDS, SUPPRESSION_KINDS, SUPPRESSION_REASONS, type RetentionSettings } from "@/modules/compliance/labels";

const initial: FormState = {};

const PLACEHOLDERS: Record<string, string> = {
  domain: "ornekfirma.com.tr",
  email: "info@ornekfirma.com.tr",
  phone: "0212 555 00 00",
  name_city: "Örnek Lojistik A.Ş.",
};

export function AddSuppressionForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState("domain");
  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await addSuppressionAction(prev, fd);
    if (result.success) {
      ref.current?.reset();
      setKind("domain");
    }
    return result;
  }, initial);
  const v = state.success ? undefined : state.values;
  return (
    <form
      ref={ref}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        // Submitted by hand: an automatic form reset would put the type select back to its first option.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <FormMessage state={state} />
      <Field label="Neye göre engellensin?" htmlFor="sup-kind">
        <Select id="sup-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          {SUPPRESSION_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={KIND_LABELS[kind as keyof typeof KIND_LABELS] ?? "Değer"} htmlFor="sup-value">
        <Input
          id="sup-value"
          name="value"
          required
          maxLength={200}
          defaultValue={v?.value}
          key={`v-${v?.value ?? ""}`}
          placeholder={PLACEHOLDERS[kind]}
          aria-invalid={Boolean(state.fieldErrors?.value)}
          aria-describedby={state.fieldErrors?.value ? "value-error" : undefined}
        />
        <FieldError state={state} name="value" />
      </Field>
      {kind === "name_city" ? (
        <Field label="İl" htmlFor="sup-city">
          <Select id="sup-city" name="city" defaultValue={v?.city ?? ""} key={`c-${v?.city ?? ""}`} aria-invalid={Boolean(state.fieldErrors?.city)}>
            <option value="">İl seçin</option>
            {PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </Select>
          <FieldError state={state} name="city" />
        </Field>
      ) : null}
      <Field label="Gerekçe" htmlFor="sup-reason">
        <Select id="sup-reason" name="reason" defaultValue={v?.reason ?? "objection"} key={`r-${v?.reason ?? ""}`}>
          {Object.entries(SUPPRESSION_REASONS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Not (isteğe bağlı)" htmlFor="sup-note" hint="Talep tarihi, başvuru numarası gibi. Kişisel veri yazmayın.">
        <Input id="sup-note" name="note" maxLength={500} defaultValue={v?.note} key={`n-${v?.note ?? ""}`} />
      </Field>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Ekleniyor…" : "Engelleme listesine ekle"}
      </Button>
    </form>
  );
}

export function RemoveSuppressionButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(removeSuppressionAction, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Engelleme kaldırılsın mı? Bu değere sahip firmalar sonraki aramalarda yeniden bulunabilir.")) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="secondary" disabled={pending}>
        Kaldır
      </Button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}

export function RetentionForm({ settings }: { settings: RetentionSettings }) {
  const [state, action, pending] = useActionState(saveRetentionAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      {RETENTION_FIELDS.map((f) => (
        <Field key={f.key} label={`${f.label} (gün)`} htmlFor={`ret-${f.key}`} hint={`${f.hint} ${f.min}–${f.max} gün.`}>
          <Input id={`ret-${f.key}`} name={f.key} type="number" inputMode="numeric" min={f.min} max={f.max} defaultValue={settings[f.key]} className="max-w-40" />
        </Field>
      ))}
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Kaydediliyor…" : "Kaydet"}
      </Button>
    </form>
  );
}

export function EraseCompanyForm({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(eraseCompanyAction, initial);
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="danger" onClick={() => setOpen(true)} className="self-start">
        Veri silme / itiraz talebi
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-[#fecdca] bg-[#fffbfa] p-4">
      <FormMessage state={state} />
      <input type="hidden" name="companyId" value={companyId} />
      <p className="text-sm">
        Firma, notları, etiketleri ve kaynak kayıtları <strong>kalıcı olarak silinir</strong>. Alan adı, e-postaları, telefonları ve adı+ili engelleme listesine eklenir;
        sonraki aramalarda yeniden eklenmez ve dışa aktarılmaz.
      </p>
      <Field label="Gerekçe" htmlFor="erase-reason">
        <Select id="erase-reason" name="reason" defaultValue="deletion">
          {Object.entries(SUPPRESSION_REASONS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Not (isteğe bağlı)" htmlFor="erase-note" hint="Talep tarihi, başvuru numarası gibi.">
        <Input id="erase-note" name="note" maxLength={500} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" className="mt-0.5 size-4 accent-[#d92d20]" />
        Bu firmanın verilerinin kalıcı olarak silineceğini anlıyorum.
      </label>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? "Siliniyor…" : "Sil ve engelle"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
