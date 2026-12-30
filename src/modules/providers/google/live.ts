// Live names for companies of which only the place_id is stored. Google's terms forbid saving
// the name, so it is fetched when someone looks at the company, shown, and thrown away.
// Docs: https://developers.google.com/maps/documentation/places/web-service/place-details
import { and, eq, inArray, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { apiUsage, sourceRecords } from "@/db/schema";
import { disabledProviderKeys } from "@/modules/runs/repo";
import { placesConfig, type PlacesConfig } from "./places";
import { samplePlaceById } from "./sample";
import type { PlaceResult } from "./types";

export const MAX_LIVE_NAMES = 50;
/** displayName is a "Place Details Pro" field: 5,000 free per month, then $17 per 1,000 (Dec 2026). */
const MASK = "displayName,formattedAddress";
const USAGE_KEY = "google_place_details";

export type LiveName = { ok: true; name: string; address: string | null } | { ok: false; reason: "limit" | "not_found" | "unavailable" };

/** Reserves `n` requests in this month's allowance; false when they no longer fit. */
export async function reserveRequests(n: number, limit: number, db: Db = defaultDb, now = new Date()): Promise<boolean> {
  if (n > limit) return false;
  const rows = await db
    .insert(apiUsage)
    .values({ key: USAGE_KEY, month: now.toISOString().slice(0, 7), requests: n })
    .onConflictDoUpdate({ target: [apiUsage.key, apiUsage.month], set: { requests: sql`${apiUsage.requests} + ${n}` }, setWhere: sql`${apiUsage.requests} + ${n} <= ${limit}` })
    .returning({ n: apiUsage.requests });
  return rows.length > 0;
}

type Deps = { db?: Db; config?: PlacesConfig; fetchImpl?: typeof fetch };

/** Names for place ids this workspace has found itself; other ids are ignored, so the key cannot be used as an open proxy. */
export async function liveNames(workspaceId: string, placeIds: string[], deps: Deps = {}): Promise<Record<string, LiveName>> {
  const db = deps.db ?? defaultDb;
  const cfg = deps.config ?? placesConfig();
  const doFetch = deps.fetchImpl ?? fetch;
  const asked = [...new Set(placeIds)].slice(0, MAX_LIVE_NAMES);
  if (!asked.length) return {};
  const known = await db
    .selectDistinct({ id: sourceRecords.providerRecordId })
    .from(sourceRecords)
    .where(and(eq(sourceRecords.workspaceId, workspaceId), eq(sourceRecords.providerKey, "google_places"), inArray(sourceRecords.providerRecordId, asked)));
  const out: Record<string, LiveName> = {};
  const fromPlace = (p: PlaceResult | null): LiveName => (p?.displayName?.text ? { ok: true, name: p.displayName.text, address: p.formattedAddress ?? null } : { ok: false, reason: "not_found" });

  const real: string[] = [];
  for (const { id } of known) {
    if (id.startsWith("ornek_place_")) out[id] = fromPlace(samplePlaceById(id));
    else real.push(id);
  }
  if (!real.length) return out;
  const all = (reason: "limit" | "unavailable") => real.forEach((id) => (out[id] = { ok: false, reason }));
  if (!cfg.apiKey || (await disabledProviderKeys(workspaceId, db)).includes("google_places")) all("unavailable");
  else if (!(await reserveRequests(real.length, cfg.monthlyDetailsLimit, db))) all("limit");
  else {
    const one = async (id: string): Promise<LiveName> => {
      try {
        const res = await doFetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?languageCode=tr&regionCode=TR`, {
          headers: { "X-Goog-Api-Key": cfg.apiKey!, "X-Goog-FieldMask": MASK },
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (res.status === 404) return { ok: false, reason: "not_found" };
        return res.ok ? fromPlace((await res.json()) as PlaceResult) : { ok: false, reason: "unavailable" };
      } catch {
        return { ok: false, reason: "unavailable" };
      }
    };
    for (let i = 0; i < real.length; i += 10) {
      const batch = real.slice(i, i + 10);
      const names = await Promise.all(batch.map(one));
      batch.forEach((id, j) => (out[id] = names[j]));
    }
  }
  return out;
}
