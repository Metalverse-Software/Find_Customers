import { assignableRoles, can, isRoleName, type RoleName } from "@/modules/auth/permissions";

type Target = { memberId: string; role: string };

/**
 * Business rules for membership changes, kept pure so they can be unit-tested.
 * Return a Turkish error message, or null when the change is allowed.
 */
export function checkRoleChange(input: {
  actorRole: string;
  actorMemberId: string;
  target: Target;
  newRole: string;
  ownerCount: number;
}): string | null {
  const { actorRole, actorMemberId, target, newRole, ownerCount } = input;
  if (!can(actorRole, "member", "update")) return "Üye rollerini değiştirme yetkiniz yok.";
  if (!isRoleName(newRole)) return "Geçersiz rol.";
  if (target.role === newRole) return null;
  if (target.role === "owner" && actorRole !== "owner") return "Sahip rolündeki bir üyeyi yalnızca başka bir Sahip değiştirebilir.";
  if (!assignableRoles(actorRole).includes(newRole as RoleName)) return "Bu rolü atama yetkiniz yok.";
  if (target.role === "owner" && ownerCount <= 1) return "Çalışma alanında en az bir Sahip kalmalı.";
  if (target.memberId === actorMemberId && actorRole === "owner" && ownerCount <= 1) return "Çalışma alanında en az bir Sahip kalmalı.";
  return null;
}

export function checkRemoval(input: {
  actorRole: string;
  actorMemberId: string;
  target: Target;
  ownerCount: number;
}): string | null {
  const { actorRole, actorMemberId, target, ownerCount } = input;
  if (!can(actorRole, "member", "delete")) return "Üye çıkarma yetkiniz yok.";
  if (target.memberId === actorMemberId) return "Kendinizi çalışma alanından çıkaramazsınız.";
  if (target.role === "owner" && actorRole !== "owner") return "Sahip rolündeki bir üyeyi yalnızca başka bir Sahip çıkarabilir.";
  if (target.role === "owner" && ownerCount <= 1) return "Çalışma alanında en az bir Sahip kalmalı.";
  return null;
}

export function checkInvite(actorRole: string, role: string): string | null {
  if (!can(actorRole, "invitation", "create")) return "Kullanıcı davet etme yetkiniz yok.";
  if (!isRoleName(role)) return "Geçersiz rol.";
  if (!assignableRoles(actorRole).includes(role)) return "Bu rolle davet gönderme yetkiniz yok.";
  return null;
}

/** Safe post-login redirect target: only same-site relative paths. */
export function safeNextPath(next: string | null | undefined, fallback = "/panel"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
