import { cx } from "@/components/ui";
import { statusLabel } from "@/modules/runs/status";

const TONES: Record<string, string> = {
  queued: "bg-[#f2f4f7] text-[#344054]",
  running: "bg-[#eff8ff] text-[#175cd3]",
  completed: "bg-brand-100 text-brand-800",
  completed_with_warnings: "bg-[#fffaeb] text-[#b54708]",
  failed: "bg-[#fef3f2] text-[#b42318]",
  cancelled: "bg-[#f2f4f7] text-[#475467]",
};

export function RunStatusBadge({ status }: { status: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONES[status] ?? TONES.queued)}>
      {status === "running" ? <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-current" /> : null}
      {statusLabel(status)}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span
      className="inline-flex items-center rounded border border-[#f79009] bg-[#fffaeb] px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-[#b54708]"
      title="Örnek veri: gerçek bir firmaya ait değildir"
    >
      DEMO
    </span>
  );
}
