import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CriteriaWizard } from "@/components/search/criteria-wizard";
import { PageHeader } from "@/components/ui";
import { can } from "@/modules/auth/permissions";
import { sourceOptions } from "@/modules/providers/registry";
import { disabledProviderKeys } from "@/modules/runs/repo";
import { emptyCriteria } from "@/modules/search/criteria";
import { getSearchProfile } from "@/modules/search/profiles";
import { requirePermission } from "@/modules/workspace/context";

export const metadata: Metadata = { title: "Müşteri Bul" };

export default async function FindLeadsPage({ searchParams }: PageProps<"/musteri-bul">) {
  const ctx = await requirePermission("search", "create");
  const sp = await searchParams;
  const profileId = typeof sp.profil === "string" ? sp.profil : null;
  const profile = profileId ? await getSearchProfile(ctx.workspace.id, profileId) : null;
  if (profileId && !profile) notFound();
  const sources = sourceOptions(await disabledProviderKeys(ctx.workspace.id));
  // New profiles start with the sources that work today, so a first search can run at once.
  const initialCriteria = profile?.criteria ?? { ...emptyCriteria(), sources: sources.filter((s) => s.available).map((s) => s.key) };

  return (
    <>
      <PageHeader
        title={profile ? profile.name : "Müşteri Bul"}
        description={
          profile
            ? "Kayıtlı arama profilini düzenliyorsunuz."
            : "Aradığınız firmaları tarif edin. Profili kaydedip daha sonra tekrar kullanabilirsiniz."
        }
      />
      <CriteriaWizard
        key={profile?.id ?? "new"}
        profileId={profile?.id ?? null}
        initialName={profile?.name ?? ""}
        initialCriteria={initialCriteria}
        saved={sp.kaydedildi === "1"}
        startError={typeof sp.baslatilamadi === "string" ? sp.baslatilamadi.slice(0, 300) : null}
        sources={sources}
        canRun={can(ctx.role, "search", "run")}
      />
    </>
  );
}
