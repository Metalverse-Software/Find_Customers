import type { NextRequest } from "next/server";
import { z } from "zod";
import { can } from "@/modules/auth/permissions";
import { MAX_LIVE_NAMES, liveNames } from "@/modules/providers/google/live";
import { getWorkspaceContext } from "@/modules/workspace/context";

const body = z.object({ ids: z.array(z.string().min(1).max(300)).max(MAX_LIVE_NAMES) });

/** POST /api/isletme-adlari — live Google names for the workspace's nameless companies. Never cached or stored. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new Response("Geçersiz istek.", { status: 403 });
  const ctx = await getWorkspaceContext();
  if (!can(ctx.role, "lead", "read")) return new Response("Bu işlem için yetkiniz yok.", { status: 403 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response("Geçersiz istek.", { status: 400 });
  return Response.json(await liveNames(ctx.workspace.id, parsed.data.ids), { headers: { "Cache-Control": "no-store" } });
}
