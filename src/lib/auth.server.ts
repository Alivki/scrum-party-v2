import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, username } from "better-auth/plugins";
import { db } from "~/lib/db";
import * as schema from "~/lib/db/schema";

// On Railway, RAILWAY_PUBLIC_DOMAIN is set automatically, so BETTER_AUTH_URL
// only needs setting for a custom domain.
const baseURL =
  process.env.BETTER_AUTH_URL ??
  (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : "http://localhost:3000");

const trustedOrigins = Array.from(
  new Set(
    [
      baseURL,
      ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000"]),
      ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ],
  ),
);

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret) {
  throw new Error(
    "BETTER_AUTH_SECRET is not set. Generate one with `openssl rand -base64 32` and add it to .env.local (or your hosting provider).",
  );
}

export const auth = betterAuth({
  baseURL,
  secret,
  trustedOrigins,

  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),

  // username plugin requires email/password to be enabled; we use a synthetic
  // email per signup since the user-facing form only asks for name + password.
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    autoSignIn: true,
    minPasswordLength: 6,
  },

  user: {
    additionalFields: {
      avatar: { type: "string", required: false, input: false },
    },
  },

  advanced: {
    // Railway's proxy passes the client's address on in these headers. Without
    // them every guest shares one rate-limit bucket, and a room full of people
    // signing in at once gets locked out.
    ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
    cookiePrefix: "scrum-party2.0",
    defaultCookieAttributes: {
      sameSite: "lax",
    },
  },

  plugins: [
    username({
      minUsernameLength: 1,
      maxUsernameLength: 40,
      // Same rule as the sign-up form. The default doesn't allow "-".
      usernameValidator: (name) => /^[a-z0-9._-]{1,40}$/i.test(name),
    }),
    admin({
      defaultRole: "user",
      adminRoles: ["admin"],
    }),
  ],

});

export type Session = typeof auth.$Infer.Session;
