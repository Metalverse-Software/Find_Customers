import { Alert } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";

export function FormMessage({ state }: { state: FormState }) {
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (state.success) return <Alert tone="success">{state.success}</Alert>;
  return null;
}

export function FieldError({ state, name }: { state: FormState; name: string }) {
  const msg = state.fieldErrors?.[name];
  return msg ? (
    <p id={`${name}-error`} className="text-xs font-medium text-[#b42318]">
      {msg}
    </p>
  ) : null;
}
