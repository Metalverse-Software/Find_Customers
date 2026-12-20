import { cx } from "@/components/ui";
import { BAND_LABELS, type Band } from "@/modules/leads/scoring";
import { isCompanyStatus, STATUS_LABELS, STATUS_TONES } from "@/modules/leads/status";

export function CompanyStatusBadge({ status }: { status: string }) {
  const s = isCompanyStatus(status) ? status : "new";
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", STATUS_TONES[s])}>{STATUS_LABELS[s]}</span>;
}

const BAND_TONES: Record<Band, string> = {
  strong: "bg-brand-600 text-white",
  good: "bg-brand-100 text-brand-800",
  possible: "bg-[#fffaeb] text-[#b54708]",
  weak: "bg-[#f2f4f7] text-[#475467]",
};

export function ScoreBadge({ score, band }: { score: number | null; band: Band | null }) {
  if (score === null || band === null) return <span className="text-xs text-muted">Puanlanmadı</span>;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className={cx("inline-flex h-7 min-w-9 items-center justify-center rounded-md px-1.5 text-sm font-bold tabular-nums", BAND_TONES[band])}>{score}</span>
      <span className="text-xs text-muted">{BAND_LABELS[band]}</span>
    </span>
  );
}

/** Small meter for the share of core fields that are filled. */
export function CompletenessMeter({ value, conflicts }: { value: number; conflicts: number }) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2">
        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#eaecf0]" aria-hidden="true">
          <span className="block h-full rounded-full bg-brand-600" style={{ width: `${value}%` }} />
        </span>
        <span className="text-xs tabular-nums text-muted">%{value}</span>
      </span>
      {conflicts > 0 ? <span className="text-xs font-semibold text-[#b54708]">{conflicts} çakışma</span> : null}
    </span>
  );
}
