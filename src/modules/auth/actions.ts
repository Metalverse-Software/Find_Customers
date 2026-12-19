"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { env } from "@/lib/env";
import { createWorkspaceForUser } from "@/modules/workspace/service";
import { safeNextPath } from "@/modules/workspace/rules";
import { authErrorMessage } from "./errors";

export type FormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** Non-secret values to put back in the form after an error (React resets forms after an action). */
  values?: Record<string, string>;
};

const SECRET_FIELDS = new Set(["password", "confirm", "token"]);

function keepValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !SECRET_FIELDS.has(key) && !key.startsWith("$")) out[key] = value;
  }
  return out;
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

const email = z.string().trim().toLowerCase().email("Geçerli bir e-posta adresi girin.");
const password = z.string().min(10, "Şifre en az 10 karakter olmalı.").max(128, "Şifre çok uzun.");

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Adınızı yazın.").max(100),
  email,
  password,
  workspaceName: z.string().trim().max(80).optional(),
  next: z.string().optional(),
});

/** A sign-up that comes from an invitation link joins that workspace instead of creating one. */
function isInvitationPath(path: string) {
  return /^\/davet\/[A-Za-z0-9-]+$/.test(path);
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!env().ALLOW_SIGNUP) return { error: "Yeni hesap oluşturma kapalı. Yöneticinizden davet isteyin." };
  const parsed = signUpSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: keepValues(formData) };
  const { name, email, password, workspaceName } = parsed.data;
  const next = safeNextPath(parsed.data.next);
  const viaInvitation = isInvitationPath(next);
  if (!viaInvitation && (!workspaceName || workspaceName.length < 2)) {
    return { fieldErrors: { workspaceName: "Çalışma alanı adını yazın." }, values: keepValues(formData) };
  }
  try {
    const res = await getAuth().api.signUpEmail({ body: { name, email, password }, headers: await headers() });
    if (!viaInvitation && workspaceName) await createWorkspaceForUser(res.user.id, workspaceName);
  } catch (err) {
    return { error: authErrorMessage(err), values: keepValues(formData) };
  }
  if (env().REQUIRE_EMAIL_VERIFICATION) {
    return { success: "Hesabınız oluşturuldu. E-posta adresinize gönderdiğimiz bağlantıyla hesabınızı doğrulayın." };
  }
  redirect(viaInvitation ? next : "/panel");
}

const signInSchema = z.object({ email, password: z.string().min(1, "Şifrenizi yazın."), next: z.string().optional() });

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: keepValues(formData) };
  try {
    await getAuth().api.signInEmail({
      body: { email: parsed.data.email, password: parsed.data.password },
      headers: await headers(),
    });
  } catch (err) {
    return { error: authErrorMessage(err), values: keepValues(formData) };
  }
  redirect(safeNextPath(parsed.data.next));
}

export async function signOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/giris");
}

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: keepValues(formData) };
  try {
    await getAuth().api.requestPasswordReset({ body: { email: parsed.data.email, redirectTo: "/sifre-sifirla" } });
  } catch {
    // Same answer whether or not the address exists, so accounts cannot be discovered this way.
  }
  return { success: "Bu adrese kayıtlı bir hesap varsa şifre sıfırlama bağlantısı gönderildi." };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ token: z.string().min(1, "Bağlantı geçersiz."), password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "Şifreler aynı değil.", path: ["confirm"] })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values: keepValues(formData) };
  try {
    await getAuth().api.resetPassword({ body: { newPassword: parsed.data.password, token: parsed.data.token } });
  } catch (err) {
    return { error: authErrorMessage(err), values: keepValues(formData) };
  }
  redirect("/giris?sifre=yenilendi");
}
