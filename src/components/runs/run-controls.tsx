"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { cancelRunAction, startRunAction } from "@/modules/runs/actions";

const initial: FormState = {};

/** Re-renders the server page every few seconds while a run is active. */
export function AutoRefresh({ active, intervalMs = 2000 }: { active: boolean; intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(t);
  }, [active, intervalMs, router]);
  return null;
}

export function StartRunButton({ profileId, label = "Çalıştır" }: { profileId: string; label?: string }) {
  const [state, action, pending] = useActionState(startRunAction, initial);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="profileId" value={profileId} />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Başlatılıyor…" : label}
      </Button>
      {state.error ? <p className="max-w-xs text-right text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </form>
  );
}

export function CancelRunButton({ runId }: { runId: string }) {
  const [state, action, pending] = useActionState(cancelRunAction, initial);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="runId" value={runId} />
      <Button type="submit" variant="danger" disabled={pending || Boolean(state.success)}>
        {pending ? "Durduruluyor…" : "Aramayı durdur"}
      </Button>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
      {state.success ? <p className="text-xs font-medium text-brand-700" role="status">{state.success}</p> : null}
    </form>
  );
}
