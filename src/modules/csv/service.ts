import "server-only";
import { and, count, desc, eq } from "drizzle-orm";
import { db as defaultDb, type Db } from "@/db";
import { csvImportRows, csvImports, user } from "@/db/schema";
import { decodeCsv, detectDelimiter, MAX_CSV_ROWS, parseCsv, type CsvField } from "./parse";
import { rowToCompany } from "./rows";

export type CsvImportSummary = { importId: string; rows: number; skipped: number; droppedEmails: number; truncated: boolean; encoding: string };

/** Stores an uploaded CSV as a searchable list. The first row is the header. */
export async function createCsvImport(
  input: { workspaceId: string; userId: string; fileName: string; bytes: Uint8Array; mapping: (CsvField | "")[] },
  db: Db = defaultDb,
): Promise<CsvImportSummary> {
  const { text, encoding } = decodeCsv(input.bytes);
  const all = parseCsv(text, detectDelimiter(text));
  const [headers = [], ...body] = all;
  const data = body.slice(0, MAX_CSV_ROWS);
  const mappingRecord: Record<string, string> = {};
  headers.forEach((h, i) => {
    if (input.mapping[i]) mappingRecord[h || `Sütun ${i + 1}`] = input.mapping[i];
  });

  let skipped = 0;
  let droppedEmails = 0;
  const rows: { rowNumber: number; company: Record<string, unknown> }[] = [];
  data.forEach((cells, i) => {
    const r = rowToCompany(cells, input.mapping);
    if ("skip" in r) {
      skipped++;
      return;
    }
    droppedEmails += r.droppedEmails;
    rows.push({ rowNumber: i + 2, company: r.company as unknown as Record<string, unknown> });
  });

  return db.transaction(async (tx) => {
    const [imp] = await tx
      .insert(csvImports)
      .values({
        workspaceId: input.workspaceId,
        fileName: input.fileName.slice(0, 200),
        rowCount: rows.length,
        skippedCount: skipped,
        mapping: mappingRecord,
        createdBy: input.userId,
      })
      .returning({ id: csvImports.id });
    for (let i = 0; i < rows.length; i += 500) {
      await tx.insert(csvImportRows).values(rows.slice(i, i + 500).map((r) => ({ importId: imp.id, workspaceId: input.workspaceId, ...r })));
    }
    return { importId: imp.id, rows: rows.length, skipped, droppedEmails, truncated: body.length > MAX_CSV_ROWS, encoding };
  });
}

export async function listCsvImports(workspaceId: string, db: Db = defaultDb) {
  return db
    .select({
      id: csvImports.id,
      fileName: csvImports.fileName,
      rowCount: csvImports.rowCount,
      skippedCount: csvImports.skippedCount,
      mapping: csvImports.mapping,
      status: csvImports.status,
      createdAt: csvImports.createdAt,
      creator: user.name,
    })
    .from(csvImports)
    .leftJoin(user, eq(user.id, csvImports.createdBy))
    .where(eq(csvImports.workspaceId, workspaceId))
    .orderBy(desc(csvImports.createdAt));
}

export async function activeCsvRowCount(workspaceId: string, db: Db = defaultDb): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(csvImportRows)
    .innerJoin(csvImports, eq(csvImports.id, csvImportRows.importId))
    .where(and(eq(csvImportRows.workspaceId, workspaceId), eq(csvImports.status, "active")));
  return r?.n ?? 0;
}

export async function setCsvImportStatus(workspaceId: string, id: string, status: "active" | "archived", db: Db = defaultDb): Promise<boolean> {
  const res = await db
    .update(csvImports)
    .set({ status })
    .where(and(eq(csvImports.workspaceId, workspaceId), eq(csvImports.id, id)))
    .returning({ id: csvImports.id });
  return res.length > 0;
}

export async function deleteCsvImport(workspaceId: string, id: string, db: Db = defaultDb): Promise<boolean> {
  const res = await db.delete(csvImports).where(and(eq(csvImports.workspaceId, workspaceId), eq(csvImports.id, id))).returning({ id: csvImports.id });
  return res.length > 0;
}
