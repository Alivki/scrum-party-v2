import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "~/lib/db";
import { user as userTable } from "~/lib/db/schema";
import { getSessionUser, requireAdmin, requireUser, toCurrentUser } from "~/lib/guards.server";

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
