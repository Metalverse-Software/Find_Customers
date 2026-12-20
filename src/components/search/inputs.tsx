"use client";

import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { PROVINCES, locationLabel, sameLocation, type LocationRef } from "@/data/locations";
import { Input, Label, cx } from "@/components/ui";
import { trMatches, trSearchKey } from "@/lib/tr/normalize";

function Chip({ children, onRemove, tone = "brand" }: { children: ReactNode; onRemove: () => void; tone?: "brand" | "red" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm font-medium",
        tone === "brand" ? "bg-brand-100 text-brand-800" : "bg-[#fef3f2] text-[#b42318]",
      )}
    >
      {children}
      <button
        type="button"
        onClick={onRemove}
        className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-black/10"
        aria-label={`${typeof children === "string" ? children : "Öğeyi"} kaldır`}
      >
        ×
      </button>
    </span>
  );
}

/** Free-text list input: Enter or comma adds a term; duplicates are ignored (Turkish-insensitive). */
export function TagInput(props: {
  label: string;
  hint?: string;
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  tone?: "brand" | "red";
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
    const next = [...props.values];
    for (const p of parts) if (!next.some((v) => trSearchKey(v) === trSearchKey(p))) next.push(p.slice(0, 60));
    props.onChange(next);
    setDraft("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === "Enter" || e.key === ",") && draft.trim()) {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && !draft && props.values.length) {
      props.onChange(props.values.slice(0, -1));
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      {props.values.length ? (
        <div className="flex flex-wrap gap-1.5">
          {props.values.map((v) => (
            <Chip key={v} tone={props.tone} onRemove={() => props.onChange(props.values.filter((x) => x !== v))}>
              {v}
            </Chip>
          ))}
        </div>
      ) : null}
      <Input
        id={id}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={() => draft.trim() && add(draft)}
        placeholder={props.placeholder ?? "Yazın ve Enter'a basın"}
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
      {props.hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}

type Option = { ref: LocationRef; label: string; key: string; kind: "il" | "ilçe" };

const ALL_OPTIONS: Option[] = PROVINCES.flatMap((p) => [
  { ref: { cityCode: p.code }, label: p.name, key: trSearchKey(p.name), kind: "il" as const },
  ...p.districts.map((d) => ({
    ref: { cityCode: p.code, district: d },
    label: `${p.name} / ${d}`,
    key: trSearchKey(`${d} ${p.name}`),
    kind: "ilçe" as const,
  })),
]);

/** Province/district picker with Turkish accent-insensitive search ("sisli" finds "Şişli"). */
export function LocationPicker(props: {
  label: string;
  hint?: string;
  values: LocationRef[];
  onChange: (values: LocationRef[]) => void;
  tone?: "brand" | "red";
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = trSearchKey(query);
    if (!q) return [];
    const hits = ALL_OPTIONS.filter((o) => trMatches(o.key, q) && !props.values.some((v) => sameLocation(v, o.ref)));
    // Provinces first, then districts whose name starts with the query.
    hits.sort((a, b) => (a.kind === b.kind ? a.label.localeCompare(b.label, "tr-TR") : a.kind === "il" ? -1 : 1));
    return hits.slice(0, 12);
  }, [query, props.values]);
  const add = (o: Option) => {
    props.onChange([...props.values, o.ref]);
    setQuery("");
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{props.label}</Label>
      {props.values.length ? (
        <div className="flex flex-wrap gap-1.5">
          {props.values.map((v) => (
            <Chip key={`${v.cityCode}-${v.district ?? ""}`} tone={props.tone} onRemove={() => props.onChange(props.values.filter((x) => !sameLocation(x, v)))}>
              {locationLabel(v)}
            </Chip>
          ))}
        </div>
      ) : null}
      <Input
        id={id}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (results[0]) add(results[0]);
          }
        }}
        placeholder="İl veya ilçe adı yazın (örn. sisli, kadikoy, izmir)"
        autoComplete="off"
        aria-describedby={props.hint ? `${id}-hint` : undefined}
      />
      {props.hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {props.hint}
        </p>
      ) : null}
      {query && (
        <ul className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-line bg-white" aria-label="Konum önerileri">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted">Eşleşen il veya ilçe yok.</li>
          ) : (
            results.map((o) => (
              <li key={`${o.ref.cityCode}-${o.ref.district ?? ""}`}>
                <button type="button" onClick={() => add(o)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50">
                  <span>{o.label}</span>
                  <span className="text-xs text-muted">{o.kind === "il" ? "İl (tamamı)" : "İlçe"}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export function RadioGroup<T extends string>(props: {
  legend: string;
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string }[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-[#344054]">{props.legend}</legend>
      {props.options.map((o) => (
        <label key={o.value} className="flex cursor-pointer items-start gap-2.5 text-sm">
          <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span>
            <span className="font-medium">{o.label}</span>
            {o.hint ? <span className="block text-xs text-muted">{o.hint}</span> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function CheckboxGroup<T extends string>(props: {
  legend: string;
  values: T[];
  onChange: (v: T[]) => void;
  options: { value: T; label: string; hint?: string }[];
  columns?: boolean;
}) {
  const toggle = (v: T) => props.onChange(props.values.includes(v) ? props.values.filter((x) => x !== v) : [...props.values, v]);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-[#344054]">{props.legend}</legend>
      <div className={cx("grid gap-2", props.columns && "sm:grid-cols-2")}>
        {props.options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input type="checkbox" checked={props.values.includes(o.value)} onChange={() => toggle(o.value)} className="mt-0.5 h-4 w-4 accent-brand-600" />
            <span>
              <span className="font-medium">{o.label}</span>
              {o.hint ? <span className="block text-xs text-muted">{o.hint}</span> : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
