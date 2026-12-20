"use client";

import { startTransition, useActionState, useState } from "react";
import { FormMessage } from "@/components/forms/form-message";
import { Button, Select } from "@/components/ui";
import type { FormState } from "@/modules/auth/actions";
import { csvImportStatusAction, importCsvAction } from "@/modules/csv/actions";
import { autoMapping, CSV_FIELDS, decodeCsv, detectDelimiter, MAX_CSV_BYTES, parseCsv, type CsvField } from "@/modules/csv/parse";

const initial: FormState = {};
type Preview = { headers: string[]; sample: string[][]; mapping: (CsvField | "")[]; delimiter: string; encoding: string };

const DELIMITER_LABELS: Record<string, string> = { ";": "noktalı virgül", ",": "virgül", "\t": "sekme" };

export function CsvUploadForm() {
  const [state, action, pending] = useActionState(importCsvAction, initial);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    setPreview(null);
    setReadError(null);
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setReadError("Dosya en fazla 5 MB olabilir. Listeyi bölerek yükleyin.");
      return;
    }
    const { text, encoding } = decodeCsv(new Uint8Array(await file.arrayBuffer()));
    const delimiter = detectDelimiter(text);
    const rows = parseCsv(text.slice(0, 50_000), delimiter);
    if (rows.length < 2) {
      setReadError("Dosyada başlık satırı ve en az bir veri satırı olmalı.");
      return;
    }
    const headers = rows[0].map((h, i) => h.trim() || `Sütun ${i + 1}`);
    setPreview({ headers, sample: rows.slice(1, 4), mapping: autoMapping(headers), delimiter, encoding });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        // Submitted by hand so the chosen file and mapping stay in the form if the server returns an error.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <FormMessage state={state} />
      {readError ? (
        <p role="alert" className="text-sm font-medium text-[#b42318]">
          {readError}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <span id="csv-file-label" className="text-sm font-semibold text-[#344054]">
          CSV dosyası
        </span>
        {/* Native file inputs show the browser's own (often English) button text; this label keeps it Turkish. */}
        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-white p-2 text-sm focus-within:ring-2 focus-within:ring-brand-500">
          <span className="rounded-md bg-brand-50 px-3 py-1.5 font-semibold text-brand-700">Dosya seç</span>
          <span className="min-w-0 truncate text-muted">{fileName ?? "Dosya seçilmedi"}</span>
          <input
            type="file"
            name="file"
            accept=".csv,.txt,text/csv"
            required
            aria-labelledby="csv-file-label"
            onChange={(e) => {
              setFileName(e.target.files?.[0]?.name ?? null);
              void onFile(e.target.files?.[0]);
            }}
            className="sr-only"
          />
        </label>
        <span className="text-xs text-muted">
          İlk satır başlık olmalı. Ayırıcı (; , sekme) ve Türkçe karakter kodlaması otomatik bulunur. En fazla 5 MB ve 20.000 satır.
        </span>
      </div>
      {preview ? (
        <>
          <input type="hidden" name="columns" value={preview.headers.length} />
          <p className="text-xs text-muted">
            {preview.headers.length} sütun bulundu ({DELIMITER_LABELS[preview.delimiter]} ile ayrılmış, {preview.encoding === "utf-8" ? "UTF-8" : "Windows-1254"}). Her
            sütunun ne olduğunu kontrol edin; eşleşmeyenleri “Kullanma” bırakın.
          </p>
          <div className="relative">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold text-muted">
                  <th scope="col" className="py-2 pr-3">Sütun</th>
                  <th scope="col" className="hidden py-2 pr-3 sm:table-cell">Örnek değerler</th>
                  <th scope="col" className="py-2">Alan</th>
                </tr>
              </thead>
              <tbody>
                {preview.headers.map((h, i) => (
                  <tr key={`${h}-${i}`} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">{h}</td>
                    <td className="hidden w-full max-w-0 truncate py-2 pr-3 text-muted sm:table-cell">{preview.sample.map((r) => r[i]).filter(Boolean).join(" · ") || "—"}</td>
                    <td className="py-2">
                      <Select name={`map_${i}`} defaultValue={preview.mapping[i]} aria-label={`${h} sütunu`} className="w-44">
                        <option value="">Kullanma</option>
                        {Object.entries(CSV_FIELDS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <Button type="submit" variant="primary" disabled={pending || !preview} className="self-start">
        {pending ? "Yükleniyor…" : "Listeyi yükle"}
      </Button>
    </form>
  );
}

export function CsvImportButtons({ id, status, canDelete }: { id: string; status: string; canDelete: boolean }) {
  const [state, action, pending] = useActionState(csvImportStatusAction, initial);
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value={status === "active" ? "archive" : "activate"} />
          <Button type="submit" variant="secondary" disabled={pending}>
            {status === "active" ? "Arşivle" : "Etkinleştir"}
          </Button>
        </form>
        {canDelete ? (
          <form
            action={action}
            onSubmit={(e) => {
              if (!window.confirm("Liste silinsin mi? Bu listeden oluşan firmalar silinmez.")) e.preventDefault();
            }}
          >
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="op" value="delete" />
            <Button type="submit" variant="danger" disabled={pending}>
              Sil
            </Button>
          </form>
        ) : null}
      </div>
      {state.error ? <p className="text-xs font-medium text-[#b42318]">{state.error}</p> : null}
    </div>
  );
}
