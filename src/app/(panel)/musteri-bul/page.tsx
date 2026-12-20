import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CriteriaWizard } from "@/components/search/criteria-wizard";
import { PageHeader } from "@/components/ui";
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
        initialCriteria={profile?.criteria ?? emptyCriteria()}
        saved={sp.kaydedildi === "1"}
      />
    </>
  );
}
