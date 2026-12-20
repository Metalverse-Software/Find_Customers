import type { IconName } from "@/components/icons";
import { can, type Action, type Resource } from "@/modules/auth/permissions";

type Requirement = { [R in Resource]: { resource: R; action: Action<R> } }[Resource];

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  requires: Requirement;
  /** Delivery phase from the plan; pages of later phases show an honest "not built yet" notice. */
  phase: number;
  group: "main" | "admin";
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/panel", label: "Panel", icon: "panel", requires: { resource: "lead", action: "read" }, phase: 1, group: "main" },
  { href: "/musteri-bul", label: "Müşteri Bul", icon: "search", requires: { resource: "search", action: "create" }, phase: 2, group: "main" },
  { href: "/musteriler", label: "Potansiyel Müşteriler", icon: "users", requires: { resource: "lead", action: "read" }, phase: 4, group: "main" },
  { href: "/listeler", label: "Listeler", icon: "list", requires: { resource: "lead", action: "read" }, phase: 4, group: "main" },
  { href: "/csv-listeleri", label: "CSV Listeleri", icon: "upload", requires: { resource: "search", action: "create" }, phase: 6, group: "main" },
  { href: "/kayitli-aramalar", label: "Kayıtlı Aramalar", icon: "bookmark", requires: { resource: "search", action: "read" }, phase: 2, group: "main" },
  { href: "/arama-gecmisi", label: "Arama Geçmişi", icon: "clock", requires: { resource: "search", action: "read" }, phase: 3, group: "main" },
  { href: "/veri-kaynaklari", label: "Veri Kaynakları", icon: "db", requires: { resource: "provider", action: "read" }, phase: 3, group: "admin" },
  { href: "/disa-aktarimlar", label: "Dışa Aktarımlar", icon: "download", requires: { resource: "lead", action: "export" }, phase: 6, group: "admin" },
  { href: "/kvkk", label: "KVKK ve Saklama", icon: "lock", requires: { resource: "privacy", action: "manage" }, phase: 6, group: "admin" },
  { href: "/ayarlar", label: "Ayarlar", icon: "settings", requires: { resource: "organization", action: "update" }, phase: 1, group: "admin" },
  { href: "/kullanicilar", label: "Kullanıcılar ve Roller", icon: "shield", requires: { resource: "member", action: "update" }, phase: 1, group: "admin" },
];

export function navForRole(role: string): NavItem[] {
  return NAV_ITEMS.filter((item) => can(role, item.requires.resource, item.requires.action as never));
}

export function navItem(href: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.href === href);
}
