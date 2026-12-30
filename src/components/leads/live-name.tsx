"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveName as Result } from "@/modules/providers/google/live";

// Rows that become visible together are asked for in one call. Results live only in the
// component on screen: Google's terms do not allow keeping them.
const BATCH = 50;
let queue = new Map<string, ((r: Result | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  const batch = queue;
  queue = new Map();
  timer = null;
  const ids = [...batch.keys()];
  for (let i = 0; i < ids.length; i += BATCH) {
    const part = ids.slice(i, i + BATCH);
    let data: Record<string, Result> = {};
    try {
      const res = await fetch("/api/isletme-adlari", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: part }) });
      if (res.ok) data = await res.json();
    } catch {
      /* shown as unavailable */
    }
    for (const id of part) batch.get(id)!.forEach((done) => done(data[id] ?? null));
  }
}

function request(id: string, done: (r: Result | null) => void) {
  queue.set(id, [...(queue.get(id) ?? []), done]);
  timer ??= setTimeout(flush, 60);
}

const REASONS = {
  limit: "Bu ayki canlı ad sınırı doldu; adı Google Maps'te görebilirsiniz",
  not_found: "Google bu işletmeyi artık göstermiyor",
  unavailable: "Ad şu anda Google'dan alınamadı",
} as const;

/** Name of a business fetched live from Google when it scrolls into view. */
export function LiveName({ placeId, fallback, showAddress = false }: { placeId: string; fallback: string; showAddress?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [result, setResult] = useState<Result | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      request(placeId, (r) => active && setResult(r));
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [placeId]);

  return (
    <span ref={ref} aria-busy={result === undefined}>
      {result === undefined ? (
        <span className="text-muted">Ad yükleniyor…</span>
      ) : result?.ok ? (
        <>
          {result.name}
          {/* Attribution Google requires next to its content; wording and case must stay as is. */}
          <span className="block text-xs font-normal text-[#5e5e5e]">
            {showAddress && result.address ? `${result.address} · ` : ""}
            <span translate="no" className="whitespace-nowrap">
              Google Maps
            </span>
          </span>
        </>
      ) : (
        <>
          {fallback}
          <span className="block text-xs font-normal text-muted">{REASONS[result?.reason ?? "unavailable"]}</span>
        </>
      )}
    </span>
  );
}
