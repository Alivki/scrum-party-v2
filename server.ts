/// <reference types="bun-types" />
import { join, normalize } from "node:path";
import ssrApp from "./dist/server/server.js";
import { auth } from "./src/lib/auth.server";
import { runMigrations } from "./src/lib/db/migrate";

const PORT = Number(process.env.PORT ?? 3000);
const CLIENT_DIR = join(import.meta.dir, "dist", "client");

// Railway starts this on every deploy, so the schema is always up to date.
await runMigrations(import.meta.dir);

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req: Request) {
    const url = new URL(req.url);

    if (url.pathname === "/api/health") return new Response("ok");

    if (url.pathname.startsWith("/api/auth/")) return auth.handler(req);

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
