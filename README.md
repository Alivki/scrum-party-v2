# scrum-party2.0

Scrumfest, iteration 2. A party scoreboard dressed up as a Scrum sprint: every drink
is an issue, its story points come from the alcohol in it, and an event is one sprint
with a burndown, team and person leaderboards, and a promille estimate per person.

## What's new since v1

- **Events.** Admins create events that run from one date and time to another (they
  can span several days). The burndown runs from start to end.
- **Sprints.** An admin can split an event into sprints (Admin → event → Sprinter: "Del
  opp" into N equal sprints, or add and edit them one by one). Everyone plans their
  issues into a sprint when they add them, so the whole night can be planned at the
  start. Issues can only be moved while their sprint is running: one planned
  for a later sprint is locked until it starts. Open issues from a sprint that's over carry over
  to the next one (their stored `sprint_id` is updated); closing one pins it to the sprint it was closed in. Each sprint has its own burndown, and tempo is added up over the
  sprints. Events without sprints work as one sprint.
- **Invite codes.** After signing up and filling in a profile, people join an event
  with its code.
- **Before, during and after.** Issues can be logged before the start, but the board is
  locked (no card moves at all) until the event starts, and they can't be closed
  (moved into or out of Ferdig) until their sprint has started; there's a
  countdown until then. After the end, Ferdig is locked and the event page shows the
  final results. Both rules are enforced on the server.
- **Teams.** Anyone can create a team, join one or leave it, one team per person per
  event. Admins can create and delete teams and move people between them.
- **Team score** = points closed + tempo. Tempo is how many points the team is ahead
  of (+) or behind (−) its burndown's ideal line right now. At the end the ideal is 0,
  so everything left unfinished counts against the team.
- **Profile** (sex, weight, height, how much you've eaten) feeds the promille model
  from ulykke-promille (`src/lib/bac.ts`, ported unchanged with its tests).
- **Charts** use `@tanstack/charts`, built like ulykke-promille's BacChart: a
  line coloured by state (promille zone, or ahead/behind on the burndown), a rule
  for each drink or closed issue, and a dot for now.
- **Pages:** person page (stats, burndown, promille chart, board, issue list); team
  page; admin projector view `/e/:id/felles` with fullscreen and a choice of
  everyone, one team or all teams side by side; admin pages for events, teams and
  people.
- **JSON export** of an event (raw rows plus computed standings) on the admin page.
- Every server function now checks the session and event membership.

### Burndown with scope changes

Issues are added while the sprint runs, so the ideal line isn't a fixed straight line
from the starting total. At every moment it's the current scope times the share of
the window that's left. Logging a drink raises the ideal line a little and the
remaining line by its full points, so you fall behind only by not finishing what
you've logged. Issues created before the start count from the start. See
`src/lib/sprint.ts` and its tests.

## Running locally

```sh
bun install
cp .env.example .env.local     # then set BETTER_AUTH_SECRET
bun dev                        # starts Postgres (Docker, localhost:5433), migrates, http://localhost:3000
bun run db:seed:dev            # once, in another terminal: demo data
```

`bun dev` needs Docker running. `bun run dev:app` starts only the app, and
`bun run db:down` stops Postgres.

`db:seed:dev` creates:

| Username | Password   | Role                                   |
| -------- | ---------- | -------------------------------------- |
| admin    | admin123   | admin                                  |
| user     | user123    | user, on "Team Backlog"                |
| kari     | user123    | user, on "Team Backlog"                |
| ola      | user123    | user, no team                          |

…and the event "Semesterslutt-sprint" from 09:00 to 23:00 today (Oslo time), split
into three sprints, invite code `DEMO42`, with issues, some already closed. Running it again rebuilds the event.
It refuses to run in production.

```sh
bun test         # sprint maths + BAC model
bun run typecheck
```

## Deploying to Railway

1. Create a project with a **Postgres** service and a service from this repo.
   `railway.json` makes Railway build the `Dockerfile` and health-check `/api/health`.
2. On the app service, set:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `BETTER_AUTH_SECRET` = output of `openssl rand -base64 32`
   - `BETTER_AUTH_URL` only if you use a custom domain (otherwise it's
     `https://$RAILWAY_PUBLIC_DOMAIN`, which Railway sets).
3. Deploy. Migrations in `drizzle/` run on every boot.
4. Create the admin once. Open a shell in the running service with `railway ssh`
   and run:

   ```sh
   stty -echo; printf 'Admin password: '; read -r ADMIN_SEED_PASSWORD; stty echo; echo
   ADMIN_SEED_USERNAME=admin ADMIN_SEED_PASSWORD="$ADMIN_SEED_PASSWORD" bun run db:seed
   ```

   Reading the password this way keeps it out of shell history and off the screen.
   It is never stored as a Railway variable, and the script only logs the username.
   It's idempotent: an existing user with that name is promoted to admin.

## Changing the schema

Edit `src/lib/db/schema.ts`, then `bun run db:generate` to write a new migration to
`drizzle/`. Commit it; it's applied on the next boot (or `bun run db:migrate`).

## Getting the data out

Everything is plain relational tables: `event`, `sprint`, `event_member`, `team`,
`team_member`, `issue` (one row per drink, with `sprint_id`, `created_at` and
`completed_at`), and
Better Auth's `user`. The admin page's **Eksporter JSON** gives you an event's rows
plus the computed standings. For SQL:

```sql
-- Points closed per person in an event
select u.display_username, sum(i.story_points) filter (where i.status = 'done') as closed,
       sum(i.story_points) as total, count(*) filter (where i.status = 'done' and i.alcohol_percent > 0) as drinks
from issue i join "user" u on u.id = i.user_id
where i.event_id = '<event id>'
group by u.display_username order by closed desc;

-- Points closed per team
select t.name, coalesce(sum(i.story_points) filter (where i.status = 'done'), 0) as closed
from team t
left join team_member tm on tm.team_id = t.id
left join issue i on i.user_id = tm.user_id and i.event_id = t.event_id
where t.event_id = '<event id>'
group by t.name order by closed desc;
```

Tempo, team scores and promille aren't stored; they're worked out from these rows
(`src/lib/event-stats.server.ts`), so they can always be recalculated.

## Notes

- React is pinned to 19.2.9: Bun 1.3 can't load React 19.3's production server
  build (`Expected CommonJS module to have a function wrapper`).
- Polling, not websockets: issues every 8 s, stats and burndowns every 10 s.
- The promille estimate is for fun. It's a population model and it can be well off
  for any one person.
