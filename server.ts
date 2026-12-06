/// <reference types="bun-types" />
import { stat } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { and, eq } from "drizzle-orm";
import ssrApp from "./dist/server/server.js";
import { auth } from "./src/lib/auth.server";
import { db } from "./src/lib/db";
import { eventMember } from "./src/lib/db/schema";
import { runMigrations } from "./src/lib/db/migrate";
import { wrappedEventId } from "./src/lib/wrapped";

const PORT = Number(process.env.PORT ?? 3000);
const CLIENT_DIR = join(import.meta.dir, "dist", "client");

// Railway starts this on every deploy, so the schema is always up to date.
await runMigrations(import.meta.dir);

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

/**
 * A Wrapped deck (public/wrapped/<slug>/...) is only for people who were at the
 * event, and admins. Signed out, you're sent to the login page.
 */
async function serveWrapped(req: Request, pathname: string): Promise<Response> {
  const slug = pathname.split("/")[2] ?? "";
  const eventId = wrappedEventId(slug);
  if (!eventId) return text("Fant ikke siden.", 404);

  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return new Response(null, { status: 302, headers: { location: "/" } });
  if ((session.user as { role?: string | null }).role !== "admin") {
    const [member] = await db
      .select({ userId: eventMember.userId })
      .from(eventMember)
      .where(and(eq(eventMember.eventId, eventId), eq(eventMember.userId, session.user.id)))
      .limit(1);
    if (!member) return text("Du var ikke med på dette arrangementet.", 403);
  }

  const deckDir = join(CLIENT_DIR, "wrapped", slug);
  let path = join(CLIENT_DIR, normalize(pathname));
  if (path !== deckDir && !path.startsWith(deckDir + sep)) return text("Fant ikke siden.", 404);
  if ((await stat(path).catch(() => null))?.isDirectory()) {
    if (!pathname.endsWith("/")) {
      return new Response(null, { status: 301, headers: { location: `${pathname}/${new URL(req.url).search}` } });
    }
    path = join(path, "index.html");
  }
  const file = Bun.file(path);
  if (!(await file.exists())) return text("Fant ikke siden.", 404);
  return new Response(file, {
    headers: {
      // Private: it's behind a login. Built assets have hashed names.
      "cache-control": pathname.includes("/assets/") ? "private, max-age=31536000, immutable" : "private, no-cache",
    },
  });
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req: Request) {
    const url = new URL(req.url);

    if (url.pathname === "/api/health") return new Response("ok");

    if (url.pathname.startsWith("/api/auth/")) return auth.handler(req);

    if (url.pathname.startsWith("/wrapped/") && !url.pathname.includes("..")) return serveWrapped(req, url.pathname);

    // Static files from the client build. normalize() keeps "../" out.
    if (url.pathname !== "/" && !url.pathname.includes("..")) {
      const file = Bun.file(join(CLIENT_DIR, normalize(url.pathname)));
      if (await file.exists()) {
        const immutable = url.pathname.startsWith("/assets/");
        return new Response(file, {
          headers: {
            "cache-control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=3600",
          },
        });
      }
    }

    return (ssrApp as { fetch: (req: Request) => Promise<Response> }).fetch(req);
  },
});

console.log(`scrum-party2.0 listening on http://localhost:${server.port}`);
