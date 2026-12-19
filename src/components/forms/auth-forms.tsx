"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Input, Label } from "@/components/ui";
import {
  requestPasswordResetAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
  type FormState,
} from "@/modules/auth/actions";
import { FieldError, FormMessage } from "./form-message";

const initial: FormState = {};

function TextField(props: {
  state: FormState;
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  hint?: string;
  defaultValue?: string;
}) {
  const invalid = Boolean(props.state.fieldErrors?.[props.name]);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={props.name}>{props.label}</Label>
      <Input
        id={props.name}
        name={props.name}
        type={props.type ?? "text"}
        autoComplete={props.autoComplete}
        defaultValue={props.defaultValue ?? props.state.values?.[props.name]}
        required
        aria-invalid={invalid}
        aria-describedby={invalid ? `${props.name}-error` : undefined}
      />
      {props.hint ? <p className="text-xs text-muted">{props.hint}</p> : null}
      <FieldError state={props.state} name={props.name} />
    </div>
  );
}

export function SignInForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action, pending] = useActionState(signInAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Giriş yap</h1>
      {notice ? <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800">{notice}</p> : null}
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField state={state} name="email" label="E-posta" type="email" autoComplete="email" />
      <TextField state={state} name="password" label="Şifre" type="password" autoComplete="current-password" />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Giriş yapılıyor…" : "Giriş yap"}
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/sifremi-unuttum" className="font-semibold text-brand-700">Şifremi unuttum</Link>
        <Link href="/kayit" className="font-semibold text-brand-700">Hesap oluştur</Link>
      </div>
    </form>
  );
}

export function SignUpForm({ next }: { next?: string }) {
  const viaInvitation = Boolean(next?.startsWith("/davet/"));
  const [state, action, pending] = useActionState(signUpAction, initial);
  if (state.success) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-bold">E-postanızı kontrol edin</h1>
        <FormMessage state={state} />
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Hesap oluştur</h1>
      <p className="text-sm text-muted">
        {viaInvitation
          ? "Hesabınızı oluşturduktan sonra davet edildiğiniz çalışma alanına katılacaksınız."
          : "Yeni bir çalışma alanı oluşturulur ve siz bu alanın Sahibi olursunuz."}
      </p>
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField state={state} name="name" label="Ad Soyad" autoComplete="name" />
      <TextField state={state} name="email" label="E-posta" type="email" autoComplete="email" />
      <TextField state={state} name="password" label="Şifre" type="password" autoComplete="new-password" hint="En az 10 karakter." />
      {viaInvitation ? null : (
        <TextField state={state} name="workspaceName" label="Çalışma alanı adı" hint="Örneğin şirketinizin veya ekibinizin adı." />
      )}
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Oluşturuluyor…" : "Hesap oluştur"}
      </Button>
      <p className="text-sm text-muted">
        Zaten hesabınız var mı? <Link href={next ? `/giris?next=${encodeURIComponent(next)}` : "/giris"} className="font-semibold text-brand-700">Giriş yapın</Link>
      </p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Şifremi unuttum</h1>
      <p className="text-sm text-muted">E-posta adresinizi yazın, size şifre sıfırlama bağlantısı gönderelim.</p>
      <FormMessage state={state} />
      <TextField state={state} name="email" label="E-posta" type="email" autoComplete="email" />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Gönderiliyor…" : "Bağlantı gönder"}
      </Button>
      <Link href="/giris" className="text-sm font-semibold text-brand-700">Girişe dön</Link>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, initial);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="font-display text-2xl font-bold">Yeni şifre belirleyin</h1>
      <FormMessage state={state} />
      <FieldError state={state} name="token" />
      <input type="hidden" name="token" value={token} />
      <TextField state={state} name="password" label="Yeni şifre" type="password" autoComplete="new-password" hint="En az 10 karakter." />
      <TextField state={state} name="confirm" label="Yeni şifre (tekrar)" type="password" autoComplete="new-password" />
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Kaydediliyor…" : "Şifreyi kaydet"}
      </Button>
    </form>
  );
}
