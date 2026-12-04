import { createServerFn } from "@tanstack/react-start";
import { and, asc, count, eq } from "drizzle-orm";
import { auth } from "~/lib/auth.server";
import { z } from "zod";
import { db } from "~/lib/db";
import { account, eventMember, session, user as userTable } from "~/lib/db/schema";
import { getSessionUser, requireAdmin, requireUser, toCurrentUser, toPublicUser } from "~/lib/guards.server";

export const getCurrentUser = createServerFn({ method: "GET" }).handler(async () => {
  const session = await getSessionUser();
  if (!session) return null;
  const [row] = await db.select().from(userTable).where(eq(userTable.id, session.id));
  return row ? toCurrentUser(row) : null;
});

// A data URL from photo-capture is about 15–25 kB; the cap only stops abuse.
const AvatarSchema = z
  .string()
  .max(200_000)
  .regex(/^data:image\/(jpeg|png|webp);base64,/)
  .nullable();

export const ProfileSchema = z.object({
  name: z.string().trim().min(1).max(40),
  gender: z.enum(["male", "female"]),
  weightKg: z.number().min(30).max(250),
  heightCm: z.number().min(120).max(230).nullable(),
  stomach: z.enum(["empty", "moderate", "full"]),
  avatar: AvatarSchema.optional(),
});

export const updateProfile = createServerFn({ method: "POST" })
  .validator((d: unknown) => ProfileSchema.parse(d))
  .handler(async ({ data }) => {
    const u = await requireUser();
    const { avatar, name, ...rest } = data;
    await db
      .update(userTable)
      .set({
        ...rest,
        name,
        displayUsername: name,
        updatedAt: new Date(),
        ...(avatar !== undefined ? { avatar } : {}),
      })
      .where(eq(userTable.id, u.id));
    const [row] = await db.select().from(userTable).where(eq(userTable.id, u.id));
    return toCurrentUser(row!);
  });

export const adminDeleteUser = createServerFn({ method: "POST" })
  .validator((d: unknown) => z.object({ userId: z.string().min(1) }).parse(d))
  .handler(async ({ data }) => {
    const admin = await requireAdmin();
    if (admin.id === data.userId) throw new Error("Du kan ikke slette deg selv.");
    // Sessions, memberships, team places and issues all cascade.
    await db.delete(userTable).where(eq(userTable.id, data.userId));
    return { ok: true };
  });

/** Every account, for the admin's user list: oldest first, with how many events each has joined. */
export const adminListUsers = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const [rows, memberships] = await Promise.all([
    db.select().from(userTable).orderBy(asc(userTable.createdAt)),
    db
      .select({ userId: eventMember.userId, events: count() })
      .from(eventMember)
      .groupBy(eventMember.userId),
  ]);
  const events = new Map(memberships.map((m) => [m.userId, m.events]));
  return rows.map((r) => ({
    ...toPublicUser(r),
    createdAt: r.createdAt.getTime(),
    events: events.get(r.id) ?? 0,
  }));
});

/**
 * Edit any account: display name, role, remove the photo, set a new password.
 * A new password logs the user out everywhere. Admins can't demote themselves,
 * so there's always at least one admin.
 */
export const adminUpdateUser = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        userId: z.string().min(1),
        name: z.string().trim().min(1).max(40),
        role: z.enum(["user", "admin"]),
        removeAvatar: z.boolean().default(false),
        newPassword: z.string().min(6).max(128).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdmin();
    if (admin.id === data.userId && data.role !== "admin") {
      throw new Error("Du kan ikke fjerne admin-rollen fra deg selv.");
    }
    const [existing] = await db.select().from(userTable).where(eq(userTable.id, data.userId));
    if (!existing) throw new Error("Fant ikke brukeren.");

    await db
      .update(userTable)
      .set({
        name: data.name,
        displayUsername: data.name,
        role: data.role,
        updatedAt: new Date(),
        ...(data.removeAvatar ? { avatar: null } : {}),
      })
      .where(eq(userTable.id, data.userId));

    if (data.newPassword) {
      const ctx = await auth.$context;
      const hash = await ctx.password.hash(data.newPassword);
      const updated = await db
        .update(account)
        .set({ password: hash, updatedAt: new Date() })
        .where(and(eq(account.userId, data.userId), eq(account.providerId, "credential")))
        .returning({ id: account.id });
      if (updated.length === 0) throw new Error("Brukeren har ikke passord-innlogging.");
      if (admin.id !== data.userId) await db.delete(session).where(eq(session.userId, data.userId));
    }
    return { ok: true };
  });
