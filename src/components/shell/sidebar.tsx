"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { cx } from "@/components/ui";
import type { NavItem } from "@/modules/workspace/navigation";

export function SidebarNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const groups = [items.filter((i) => i.group === "main"), items.filter((i) => i.group === "admin")].filter((g) => g.length);
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group, gi) => (
        <div key={gi} className={cx("flex flex-col gap-0.5", gi > 0 && "border-t border-line pt-2")}>
          {group.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm",
                  active ? "bg-brand-100 font-semibold text-brand-700" : "font-medium text-[#344054] hover:bg-gray-50",
                )}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}
