import type { Metadata } from "next";
import Link from "next/link";
import { AcceptInvitationForm } from "@/components/forms/workspace-forms";
import { CenteredShell } from "@/components/shell/centered";
import { Alert, buttonClass } from "@/components/ui";
import { formatDate } from "@/lib/tr/format";
import { ROLE_LABELS, isRoleName } from "@/modules/auth/permissions";
import { getSession } from "@/modules/workspace/context";
import { getInvitationSummary } from "@/modules/workspace/queries";

export const metadata: Metadata = { title: "Çalışma alanı daveti" };

export default async function InvitationPage({ params }: PageProps<"/davet/[id]">) {
  const { id } = await params;
  const [inv, session] = await Promise.all([getInvitationSummary(id), getSession()]);
  const next = encodeURIComponent(`/davet/${id}`);

  let body;
  if (!inv) {
    body = <Alert tone="error">Bu davet bulunamadı. Bağlantıyı doğru kopyaladığınızdan emin olun.</Alert>;
  } else if (inv.status !== "pending") {
    body = <Alert tone="warning">Bu davet artık geçerli değil (kullanılmış veya iptal edilmiş). Yeni bir davet isteyin.</Alert>;
  } else if (inv.expired) {
    body = <Alert tone="warning">Bu davetin süresi {formatDate(inv.expiresAt)} tarihinde doldu. Yeni bir davet isteyin.</Alert>;
  } else {
    const roleLabel = inv.role && isRoleName(inv.role) ? ROLE_LABELS[inv.role] : "İzleyici";
    const emailMatches = session ? session.user.email.toLowerCase() === inv.email.toLowerCase() : false;
    body = (
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed text-[#344054]">
          <strong>{inv.workspaceName}</strong> çalışma alanına <strong>{roleLabel}</strong> olarak davet edildiniz. Davet{" "}
          <strong>{inv.email}</strong> adresine gönderildi ve {formatDate(inv.expiresAt)} tarihine kadar geçerli.
        </p>
        {!session ? (
          <div className="flex flex-wrap gap-2.5">
            <Link href={`/giris?next=${next}`} className={buttonClass("primary")}>
              Giriş yapıp kabul et
            </Link>
            <Link href={`/kayit?next=${next}`} className={buttonClass("secondary")}>
              Hesap oluştur
            </Link>
          </div>
        ) : emailMatches ? (
          <AcceptInvitationForm invitationId={inv.id} />
        ) : (
          <Alert tone="warning">
            Şu anda {session.user.email} hesabıyla giriş yaptınız. Daveti kabul etmek için {inv.email} adresiyle giriş yapın.
          </Alert>
        )}
      </div>
    );
  }

  return (
    <CenteredShell>
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-2xl font-bold">Çalışma alanı daveti</h1>
        {body}
      </div>
    </CenteredShell>
  );
}
