/**
 * Events with a Wrapped deck. Each deck is a static build in public/wrapped/<slug>/
 * (made by the Wrapped project's `bun run site`). server.ts only serves it to
 * people signed in who were at the event, and admins.
 */
export const WRAPPED: Record<string, string> = {
  "1d50c4da-10fb-4c66-b0c5-c9f154063d3c": "scrumfest-2",
};

export const wrappedUrl = (eventId: string) => (WRAPPED[eventId] ? `/wrapped/${WRAPPED[eventId]}/` : null);

export const wrappedEventId = (slug: string) =>
  Object.entries(WRAPPED).find(([, s]) => s === slug)?.[0] ?? null;
