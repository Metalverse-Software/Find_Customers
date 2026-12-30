/** Run states and their Turkish labels. Pausing is not supported by any source yet. */
export const RUN_STATUSES = ["queued", "running", "completed", "completed_with_warnings", "failed", "cancelled"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const RUN_STATUS_LABELS: Record<RunStatus, string> = {
  queued: "Sırada",
  running: "Çalışıyor",
  completed: "Tamamlandı",
  completed_with_warnings: "Uyarılarla tamamlandı",
  failed: "Başarısız",
  cancelled: "İptal edildi",
};

export const ACTIVE_STATUSES: RunStatus[] = ["queued", "running"];

export function isActive(status: string): boolean {
  return (ACTIVE_STATUSES as string[]).includes(status);
}

export function statusLabel(status: string): string {
  return RUN_STATUS_LABELS[status as RunStatus] ?? status;
}

export const REJECT_REASON_LABELS: Record<string, string> = {
  location: "Seçilen bölgenin dışında",
  excludedLocation: "Hariç tutulan konumda",
  excludedKeyword: "Hariç tutulan kelime geçiyor",
  excludedName: "Firma adında hariç tutulan ifade var",
  opportunity: "Zorunlu fırsat kriterini karşılamıyor",
  criteria: "Kriterlerle uyuşmuyor",
  not_storable: "Saklanabilir bilgi yok (Google verisi saklanmıyor; firmanın sitesinden bilgi alınamadı)",
  suppressed: "Engelleme listesinde (KVKK itiraz/silme talebi); bilgileri saklanmadı",
};

/** Seconds between start and finish (or now, for active runs). Null before the run starts. */
export function elapsedSeconds(run: { startedAt: Date | null; finishedAt: Date | null }): number | null {
  if (!run.startedAt) return null;
  const end = run.finishedAt?.getTime() ?? Date.now();
  return Math.max(0, Math.round((end - run.startedAt.getTime()) / 1000));
}

/** True when a run has waited in the queue long enough to suggest the worker is not running. */
export function waitingTooLong(run: { status: string; createdAt: Date }, seconds = 45): boolean {
  return run.status === "queued" && Date.now() - run.createdAt.getTime() > seconds * 1000;
}

export function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m ? `${m} dk ${s} sn` : `${s} sn`;
}
