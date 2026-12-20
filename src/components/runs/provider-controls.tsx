"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { checkProviderAction, toggleProviderAction } from "@/modules/providers/actions";

const initial: FormState = {};

export function ProviderControls({ providerKey, enabled, canCheck }: { providerKey: string; enabled: boolean; canCheck: boolean }) {
  const [checkState, check, checking] = useActionState(checkProviderAction, initial);
  const [toggleState, toggle, toggling] = useActionState(toggleProviderAction, initial);
  const msg = checkState.error ?? checkState.success ?? toggleState.error ?? toggleState.success;
  const isError = Boolean(checkState.error || toggleState.error);
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap justify-end gap-2">
        {canCheck ? (
          <form action={check}>
            <input type="hidden" name="key" value={providerKey} />
            <Button type="submit" disabled={checking}>
              {checking ? "Test ediliyor…" : "Bağlantıyı test et"}
            </Button>
          </form>
        ) : null}
        <form action={toggle}>
          <input type="hidden" name="key" value={providerKey} />
          <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
          <Button type="submit" variant={enabled ? "danger" : "primary"} disabled={toggling}>
            {enabled ? "Kapat" : "Aç"}
          </Button>
        </form>
      </div>
      {msg ? (
        <p className={`max-w-xs text-right text-xs font-medium ${isError ? "text-[#b42318]" : "text-brand-700"}`} role="status">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
