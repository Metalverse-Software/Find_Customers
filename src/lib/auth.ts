import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { ROLE_PERMISSIONS, STATEMENTS } from "@/modules/auth/permissions";
import { env } from "./env";
import { sendEmail } from "./email";

const ac = createAccessControl(STATEMENTS);
const roles = {
  owner: ac.newRole(ROLE_PERMISSIONS.owner),
  admin: ac.newRole(ROLE_PERMISSIONS.admin),
  researcher: ac.newRole(ROLE_PERMISSIONS.researcher),
  viewer: ac.newRole(ROLE_PERMISSIONS.viewer),
};

function createAuth() {
  const e = env();
  return betterAuth({
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification: e.REQUIRE_EMAIL_VERIFICATION,
      disableSignUp: !e.ALLOW_SIGNUP,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Müşteri Bulucu: şifre sıfırlama",
          text: `Merhaba ${user.name},\n\nŞifrenizi sıfırlamak için bu bağlantıyı açın (1 saat geçerli):\n${url}\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.`,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: e.REQUIRE_EMAIL_VERIFICATION,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Müşteri Bulucu: e-posta adresinizi doğrulayın",
          text: `Merhaba ${user.name},\n\nHesabınızı etkinleştirmek için bu bağlantıyı açın:\n${url}`,
        });
      },
    },
    rateLimit: { enabled: true, window: 60, max: 30, storage: "database" },
    plugins: [
      organization({
        ac,
        roles,
        creatorRole: "owner",
        allowUserToCreateOrganization: true,
        invitationExpiresIn: 7 * 24 * 60 * 60,
        sendInvitationEmail: async ({ id, email, organization: org, inviter }) => {
          const url = `${e.APP_URL}/davet/${id}`;
          await sendEmail({
            to: email,
            subject: `Müşteri Bulucu: ${org.name} çalışma alanına davet`,
            text: `${inviter.user.name} sizi "${org.name}" çalışma alanına davet etti.\n\nDaveti kabul etmek için: ${url}\n\nDavet 7 gün geçerlidir.`,
          });
        },
      }),
      nextCookies(), // must stay last
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
const globalForAuth = globalThis as unknown as { auth?: Auth };

/** Lazily created so that importing this module never needs env vars (e.g. during `next build`). */
export function getAuth(): Auth {
  if (!globalForAuth.auth) globalForAuth.auth = createAuth();
  return globalForAuth.auth;
}
