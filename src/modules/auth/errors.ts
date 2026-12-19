import { APIError } from "better-auth/api";

/** Turkish messages for Better Auth error codes shown to users. */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-posta veya şifre hatalı.",
  INVALID_EMAIL: "Geçerli bir e-posta adresi girin.",
  INVALID_PASSWORD: "Şifre hatalı.",
  EMAIL_NOT_VERIFIED: "E-posta adresiniz henüz doğrulanmadı. Gelen kutunuzdaki bağlantıyı açın.",
  PASSWORD_TOO_SHORT: "Şifre en az 10 karakter olmalı.",
  PASSWORD_TOO_LONG: "Şifre çok uzun.",
  USER_ALREADY_EXISTS: "Bu e-posta adresiyle zaten bir hesap var.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Bu e-posta adresiyle zaten bir hesap var.",
  INVALID_TOKEN: "Bağlantının süresi dolmuş veya geçersiz.",
  SESSION_EXPIRED: "Oturumunuzun süresi doldu, lütfen tekrar giriş yapın.",
  YOU_ARE_NOT_ALLOWED_TO_INVITE_USERS_TO_THIS_ORGANIZATION: "Bu çalışma alanına kullanıcı davet etme yetkiniz yok.",
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: "Bu kişi zaten çalışma alanının üyesi.",
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: "Bu kişiye zaten bekleyen bir davet gönderildi.",
  INVITATION_NOT_FOUND: "Davet bulunamadı veya süresi doldu.",
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "Bu davet başka bir e-posta adresine gönderilmiş.",
  ORGANIZATION_ALREADY_EXISTS: "Bu adla bir çalışma alanı zaten var.",
  TOO_MANY_REQUESTS: "Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.",
};

export function authErrorMessage(err: unknown, fallback = "Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin."): string {
  if (err instanceof APIError) {
    const code = (err.body as { code?: string } | undefined)?.code;
    if (code && MESSAGES[code]) return MESSAGES[code];
    if (err.status === "TOO_MANY_REQUESTS") return MESSAGES.TOO_MANY_REQUESTS;
  }
  return fallback;
}
