// Pure constants and helpers for the KVKK tools; safe to import from client components.

export const SUPPRESSION_KINDS = ["domain", "email", "phone", "name_city"] as const;
export type SuppressionKind = (typeof SUPPRESSION_KINDS)[number];

export const SUPPRESSION_REASONS = {
  objection: "İtiraz (KVKK m.11)",
  deletion: "Silme talebi (KVKK m.7, m.11)",
  do_not_contact: "İletişim istemiyor",
  other: "Diğer",
} as const;
export type SuppressionReason = keyof typeof SUPPRESSION_REASONS;

export const KIND_LABELS: Record<SuppressionKind, string> = {
  domain: "Alan adı",
  email: "E-posta",
  phone: "Telefon",
  name_city: "Firma adı + il",
};

export type RetentionSettings = { rejectedRecordDays: number; runEventDays: number; exportLogDays: number; csvImportDays: number };

export const RETENTION_DEFAULTS: RetentionSettings = { rejectedRecordDays: 90, runEventDays: 180, exportLogDays: 730, csvImportDays: 365 };

export const RETENTION_FIELDS: { key: keyof RetentionSettings; label: string; hint: string; min: number; max: number }[] = [
  { key: "rejectedRecordDays", label: "Kriterlere uymayan kayıtlar", hint: "Aramada bulunup elenen kaynak kayıtları.", min: 7, max: 730 },
  { key: "runEventDays", label: "Arama olay günlükleri", hint: "Arama geçmişindeki ayrıntılı olay satırları.", min: 30, max: 1825 },
  { key: "csvImportDays", label: "Yüklenen CSV listeleri", hint: "Yüklenen dosyalardan okunan satırlar (oluşan firmalar silinmez).", min: 7, max: 1825 },
  { key: "exportLogDays", label: "Dışa aktarım kayıtları", hint: "Kimin ne zaman veri indirdiği. Hesap verebilirlik için uzun tutulması önerilir.", min: 180, max: 3650 },
];

/** Clamps user input into the allowed range for each field. */
export function sanitizeRetention(input: Partial<Record<keyof RetentionSettings, unknown>>): RetentionSettings {
  const out = { ...RETENTION_DEFAULTS };
  for (const f of RETENTION_FIELDS) {
    const n = Number.parseInt(String(input[f.key] ?? ""), 10);
    out[f.key] = Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : RETENTION_DEFAULTS[f.key];
  }
  return out;
}

