// Executes one search run. Used by the background worker; no "server-only" import.
import { and, eq, inArray, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { searchRuns, sourceRecords } from "@/db/schema";
import { getAdapter as defaultGetAdapter } from "@/modules/providers/registry";
import { ProviderError, type LeadSourceAdapter, type SiteCheck, type SourceItem, type SourcePage } from "@/modules/providers/types";
import { parseCriteria } from "@/modules/search/criteria";
import { matchCompany } from "@/modules/search/match";
import { importRunToCompanies } from "@/modules/leads/import";
import { BranchTracker, evaluateOpportunity, failsRequired } from "@/modules/leads/opportunity";
import type { SignalResult } from "@/modules/search/signals";
import { addEvent, disabledProviderKeys, getRunById, providerRequestsSince, startOfMonth, touchProfileLastRun } from "./repo";
import type { RunStatus } from "./status";
import { formatNumber } from "@/lib/tr/format";

export type RunnerDeps = {
  db: Db;
  getAdapter: (key: string) => LeadSourceAdapter | undefined;
  sleep: (ms: number) => Promise<void>;
  /** Attempts per page for transient errors, and the first backoff delay (doubles each time). */
  maxAttempts: number;
  backoffMs: number;
};

export const defaultDeps: RunnerDeps = {
  db: defaultDb,
  getAdapter: defaultGetAdapter,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  maxAttempts: 3,
  backoffMs: 1000,
};

async function cancelRequested(db: Db, runId: string): Promise<boolean> {
  const [row] = await db.select({ c: searchRuns.cancelRequested }).from(searchRuns).where(eq(searchRuns.id, runId)).limit(1);
  return row?.c ?? true;
}

/**
 * Runs the search: asks each selected source for pages, filters every record with the
 * criteria, stores it with provenance, and keeps counters and the event log up to date.
 *
 * Safe to call again for the same run (worker crash, queue retry): records are unique per
 * (run, source, source record id), so nothing is stored twice.
 */
export async function executeRun(runId: string, deps: RunnerDeps = defaultDeps): Promise<RunStatus | null> {
  const { db } = deps;
  const existing = await getRunById(runId, db);
  if (!existing) return null;

  // Claim the run. Finished or cancelled runs are left alone.
  const [run] = await db
    .update(searchRuns)
    .set({ status: "running", startedAt: sql`coalesce(${searchRuns.startedAt}, now())`, attempts: sql`${searchRuns.attempts} + 1`, heartbeatAt: new Date() })
    .where(and(eq(searchRuns.id, runId), inArray(searchRuns.status, ["queued", "running"]), eq(searchRuns.cancelRequested, false)))
    .returning();
  if (!run) {
    if (existing.status === "queued" && existing.cancelRequested) {
      await db.update(searchRuns).set({ status: "cancelled", finishedAt: new Date() }).where(eq(searchRuns.id, runId));
      return "cancelled";
    }
    return existing.status as RunStatus;
  }
  if (run.attempts > 1) await addEvent(runId, "info", "İş yeniden başlatıldı; daha önce kaydedilen sonuçlar korunuyor.", null, db);

  const parsed = parseCriteria(run.criteria);
  if (!parsed.ok) {
    await addEvent(runId, "error", "Arama kriterleri okunamadı.", null, db);
    await finish(db, runId, "failed", run.profileId);
    return "failed";
  }
  const criteria = parsed.criteria;
  const disabled = await disabledProviderKeys(run.workspaceId, db);
  const sources = [...new Set(run.sources)];
  let usableSources = 0;
  let failedSources = 0;
  let cancelled = false;
  let discoveredTotal = 0;
  const hasSignals = Object.keys(criteria.opportunity.signals).length > 0;

  for (const key of sources) {
    const adapter = deps.getAdapter(key);
    if (!adapter) {
      await addEvent(runId, "warning", `Bilinmeyen kaynak atlandı: ${key}`, key, db);
      continue;
    }
    if (disabled.includes(key)) {
      await addEvent(runId, "warning", `${adapter.displayName} bu çalışma alanında kapalı olduğu için atlandı.`, key, db);
      continue;
    }
    const av = adapter.availability();
    if (av.state !== "ready") {
      const why = av.state === "not_configured" ? `yapılandırılmadı (${av.reason})` : `henüz eklenmedi (Faz ${av.phase})`;
      await addEvent(runId, "warning", `${adapter.displayName} ${why}; bu kaynak atlandı.`, key, db);
      continue;
    }
    usableSources++;
    await addEvent(runId, "info", `${adapter.displayName} taranıyor.`, key, db);

    let cursor: string | null = null;
    let providerCount = 0;
    const branches = new BranchTracker();
    const evaluate = (item: SourceItem, emails: string[] | null | undefined, site: SiteCheck | null) =>
      evaluateOpportunity(criteria, { name: item.company.name, website: item.company.website, emails, site, reviews: item.reviews ?? null });
    let failed = false;
    do {
      if (await cancelRequested(db, runId)) {
        cancelled = true;
        break;
      }
      const remaining = criteria.maxResults - discoveredTotal;
      if (remaining <= 0) break;
      const limit = adapter.monthlyRequestLimit?.() ?? null;
      if (limit !== null && (await providerRequestsSince(key, startOfMonth(), db)) >= limit) {
        await addEvent(runId, "warning", `${adapter.displayName} için bu ayki ${formatNumber(limit)} istek sınırına ulaşıldı; bu kaynak durduruldu. Sınırı GOOGLE_PLACES_MONTHLY_REQUEST_LIMIT ile değiştirebilirsiniz.`, key, db);
        break;
      }

      let page: SourcePage | null = null;
      for (let attempt = 1; attempt <= deps.maxAttempts; attempt++) {
        try {
          page = await adapter.fetchPage(criteria, cursor, { maxResults: criteria.maxResults, attempt, workspaceId: run.workspaceId });
          break;
        } catch (err) {
          const transient = err instanceof ProviderError ? err.transient : true;
          const message = err instanceof ProviderError ? err.message : "Beklenmeyen bir hata oluştu.";
          if (transient && attempt < deps.maxAttempts) {
            const wait = deps.backoffMs * 2 ** (attempt - 1);
            await addEvent(runId, "warning", `${message} ${Math.round(wait / 1000) || 1} sn sonra yeniden denenecek (${attempt + 1}/${deps.maxAttempts}).`, key, db);
            await deps.sleep(wait);
          } else {
            await addEvent(runId, "error", `${adapter.displayName}: ${message} Bu kaynaktan alınan önceki sonuçlar korundu.`, key, db);
            failed = true;
            break;
          }
        }
      }
      if (!page) break;

      let accepted = 0;
      let rejected = 0;
      let duplicates = 0;
      let notStorable = 0;
      let slowSteps = 0;
      let processed = 0;
      for (const item of page.items.slice(0, remaining)) {
        processed++;
        if (hasSignals) branches.add(item.providerRecordId, item.company);
        const match = matchCompany(criteria, item.company);
        let opportunity: SignalResult[] = match.matched && hasSignals ? evaluate(item, item.company.emails, item.site ?? null) : [];
        // Known mismatches are dropped before the slow step of reading the website.
        const early = failsRequired(opportunity);
        let stored: { company: unknown; fields: unknown } = { company: item.company, fields: item.fields };
        let status: "accepted" | "rejected" = match.matched && !early ? "accepted" : "rejected";
        let rejectReason: string | null = early ? "opportunity" : match.matched ? null : (match.rejectedBy ?? "criteria");
        if (adapter.storable) {
          // Skip the (possibly slow) storage step for records this run already has.
          const [exists] = await db
            .select({ id: sourceRecords.id })
            .from(sourceRecords)
            .where(and(eq(sourceRecords.runId, runId), eq(sourceRecords.providerKey, key), eq(sourceRecords.providerRecordId, item.providerRecordId)))
            .limit(1);
          if (exists) {
            duplicates++;
            continue;
          }
          // Reading websites is slow: keep the heartbeat fresh and honour "stop" between items.
          if (++slowSteps % 5 === 0) {
            await db.update(searchRuns).set({ heartbeatAt: new Date() }).where(eq(searchRuns.id, runId));
            if (await cancelRequested(db, runId)) {
              processed--;
              break;
            }
          }
          const s = await adapter.storable(item, { accepted: status === "accepted", criteria });
          stored = { company: s.company, fields: s.fields };
          if (status === "accepted" && hasSignals) {
            opportunity = evaluate(item, s.company.emails ?? item.company.emails, s.site ?? null);
            if (failsRequired(opportunity)) {
              status = "rejected";
              rejectReason = "opportunity";
              const r = await adapter.storable(item, { accepted: false, criteria });
              stored = { company: r.company, fields: r.fields };
            }
          }
          if (status === "accepted" && !s.company.name) {
            status = "rejected";
            rejectReason = "not_storable";
            notStorable++;
          }
        }
        const inserted = await db
          .insert(sourceRecords)
          .values({
            workspaceId: run.workspaceId,
            runId,
            providerKey: key,
            providerRecordId: item.providerRecordId,
            sourceUrl: item.sourceUrl,
            isDemo: adapter.demo,
            data: stored,
            status,
            rejectReason,
            match: opportunity.length ? { ...match, opportunity } : match,
          })
          .onConflictDoNothing()
          .returning({ id: sourceRecords.id });
        if (inserted.length === 0) duplicates++;
        else if (status === "accepted") accepted++;
        else rejected++;
      }
      if (notStorable) {
        await addEvent(
          runId,
          "info",
          `${notStorable} uygun kayıt eklenmedi: web sitesi yok, sitesine ulaşılamadı veya sitede firma bilgisi bulunamadı (Google verisi saklanmıyor).`,
          key,
          db,
        );
      }
      const seen = processed;
      providerCount += seen;
      discoveredTotal += seen;
      await db
        .update(searchRuns)
        .set({
          discovered: sql`${searchRuns.discovered} + ${seen}`,
          accepted: sql`${searchRuns.accepted} + ${accepted}`,
          rejected: sql`${searchRuns.rejected} + ${rejected}`,
          duplicates: sql`${searchRuns.duplicates} + ${duplicates}`,
          heartbeatAt: new Date(),
          usage: sql`jsonb_set(${searchRuns.usage}, ${`{${key}}`}::text[], jsonb_build_object(
            'requests', coalesce((${searchRuns.usage} -> ${key} ->> 'requests')::int, 0) + ${page.requests},
            'estimatedCostUsd', coalesce((${searchRuns.usage} -> ${key} ->> 'estimatedCostUsd')::numeric, 0) + ${page.estimatedCostUsd ?? 0}
          ))`,
        })
        .where(eq(searchRuns.id, runId));
      cursor = page.nextCursor;
    } while (cursor);

    if (criteria.opportunity.signals.independent) {
      const dropped = await markBranches(db, runId, key, branches.repeatedRecords(), Boolean(adapter.storable));
      if (dropped) await addEvent(runId, "info", `${formatNumber(dropped)} kayıt zincir şubesi gibi göründüğü için elendi.`, key, db);
    }

    if (failed) failedSources++;
    else if (!cancelled) await addEvent(runId, "info", `${adapter.displayName} tamamlandı: ${providerCount} kayıt alındı.`, key, db);
    if (cancelled) break;
  }

  let status: RunStatus;
  if (cancelled) {
    await addEvent(runId, "info", "Arama kullanıcı isteğiyle durduruldu. O ana kadar bulunan sonuçlar korundu.", null, db);
    status = "cancelled";
  } else if (usableSources === 0) {
    await addEvent(runId, "error", "Seçilen kaynakların hiçbiri şu anda kullanılamıyor. Veri Kaynakları sayfasını kontrol edin.", null, db);
    status = "failed";
  } else if (failedSources === usableSources && discoveredTotal === 0) {
    status = "failed";
  } else {
    const [row] = await db.select({ w: searchRuns.warnings, e: searchRuns.errors }).from(searchRuns).where(eq(searchRuns.id, runId));
    status = row && (row.w > 0 || row.e > 0) ? "completed_with_warnings" : "completed";
  }
  if (status !== "failed") {
    try {
      const r = await importRunToCompanies(runId, db);
      if (r.created + r.updated + r.excluded > 0) {
        const parts = [`${formatNumber(r.created)} yeni firma eklendi`, `${formatNumber(r.updated)} firma güncellendi`];
        if (r.excluded) parts.push(`${formatNumber(r.excluded)} firma hariç tutulduğu için değiştirilmedi`);
        await addEvent(runId, "info", `Potansiyel müşteriler: ${parts.join(", ")}.`, null, db);
      }
      if (r.suppressed) {
        await db
          .update(searchRuns)
          .set({ accepted: sql`greatest(${searchRuns.accepted} - ${r.suppressed}, 0)`, rejected: sql`${searchRuns.rejected} + ${r.suppressed}` })
          .where(eq(searchRuns.id, runId));
        await addEvent(runId, "info", `${formatNumber(r.suppressed)} kayıt engelleme listesinde olduğu için saklanmadı (KVKK).`, null, db);
      }
    } catch (err) {
      console.error("[runner] firma aktarımı başarısız", err);
      await addEvent(runId, "error", "Sonuçlar Potansiyel Müşteriler listesine aktarılamadı. Arama tekrar çalıştırılabilir.", null, db);
      if (status === "completed") status = "completed_with_warnings";
    }
  }
  await finish(db, runId, status, run.profileId);
  return status;
}

/**
 * Chain branches only show once all pages are in: records of a business found at several
 * addresses are corrected afterwards, and dropped when "Bağımsız işletme" is required.
 */
async function markBranches(db: Db, runId: string, providerKey: string, recordIds: Set<string>, eraseRejected: boolean): Promise<number> {
  if (!recordIds.size) return 0;
  const rows = await db
    .select({ id: sourceRecords.id, match: sourceRecords.match })
    .from(sourceRecords)
    .where(
      and(eq(sourceRecords.runId, runId), eq(sourceRecords.providerKey, providerKey), eq(sourceRecords.status, "accepted"), inArray(sourceRecords.providerRecordId, [...recordIds])),
    );
  let dropped = 0;
  for (const r of rows) {
    const before = (r.match as { opportunity?: SignalResult[] }).opportunity ?? [];
    const opportunity = before.map((s): SignalResult =>
      s.key === "independent" && s.result === "match" ? { ...s, result: "fail", note: "Aynı işletme bu aramada birden çok adreste bulundu" } : s,
    );
    const reject = failsRequired(opportunity);
    if (reject) dropped++;
    await db
      .update(sourceRecords)
      .set({
        match: { ...r.match, opportunity },
        ...(reject ? { status: "rejected", rejectReason: "opportunity", ...(eraseRejected ? { data: { company: {}, fields: {} } } : {}) } : {}),
      })
      .where(eq(sourceRecords.id, r.id));
  }
  if (dropped) {
    await db
      .update(searchRuns)
      .set({ accepted: sql`greatest(${searchRuns.accepted} - ${dropped}, 0)`, rejected: sql`${searchRuns.rejected} + ${dropped}` })
      .where(eq(searchRuns.id, runId));
  }
  return dropped;
}

async function finish(db: Db, runId: string, status: RunStatus, profileId: string | null) {
  const now = new Date();
  await db.update(searchRuns).set({ status, finishedAt: now, heartbeatAt: now }).where(eq(searchRuns.id, runId));
  await touchProfileLastRun(profileId, now, db);
}
