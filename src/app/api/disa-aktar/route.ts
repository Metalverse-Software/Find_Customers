import type { NextRequest } from "next/server";
import { can } from "@/modules/auth/permissions";
import { createExport, type ExportFormat } from "@/modules/exports/service";
import { parseLeadFilters } from "@/modules/leads/filters";
import { getWorkspaceContext } from "@/modules/workspace/context";

/**
 * POST /api/disa-aktar — downloads the filtered leads as CSV or XLSX.
 * A plain form post (not a server action) so the browser can save the file directly.
 */
export async function POST(request: NextRequest) {
  // Same-origin only: a form on another site must not trigger a download of lead data.
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new Response("Geçersiz istek.", { status: 403 });

  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, "lead", "export")) return new Response("Bu işlem için yetkiniz yok.", { status: 403 });

  const form = await request.formData();
  const back = (error: string) => {
    const url = new URL("/disa-aktarimlar", request.nextUrl.origin);
    const q = String(form.get("query") ?? "");
    if (q) url.search = q;
    url.searchParams.set("hata", error);
    return Response.redirect(url, 303);
  };
  if (form.get("ack") !== "on") return back("onay");
  const format: ExportFormat = form.get("format") === "xlsx" ? "xlsx" : "csv";
  const params = Object.fromEntries(new URLSearchParams(String(form.get("query") ?? "")));
  const filters = parseLeadFilters(params);
  const includeDemo = form.get("includeDemo") === "on";

  const file = await createExport({ workspaceId: ctx.workspace.id, userId: ctx.user.id, format, filters, includeDemo });
  if (file.rowCount === 0) return back("bos");
  return new Response(file.data as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.fileName}"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(file.rowCount),
    },
  });
}
