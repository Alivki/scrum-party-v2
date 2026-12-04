import { Link } from "@tanstack/react-router";
import { UserAvatar } from "~/components/user-avatar";
import { Badge } from "~/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { bacZoneFor, formatPromille, zoneText } from "~/lib/bac-zones";
import { useCurrentUser } from "~/lib/session";
import type { LeaderboardEntry, Team, TeamStanding } from "~/lib/types";

/** Rank as a tracker would print it: 01, 02, … with the leader in full colour. */
function Rank({ n }: { n: number }) {
  return (
    <span className={n === 1 ? "text-foreground" : "text-muted-foreground"}>{String(n).padStart(2, "0")}</span>
  );
}

function Ahead({ value }: { value: number }) {
  const rounded = Math.round(value);
  if (rounded === 0) return <span className="text-muted-foreground">±0</span>;
  return (
    <span style={{ color: rounded > 0 ? "var(--bac-sober-text)" : "var(--bac-high-text)" }}>
      {rounded > 0 ? `+${rounded}` : rounded}
    </span>
  );
}

export function Promille({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">–</span>;
  return <span style={{ color: zoneText(bacZoneFor(value).id) }}>{formatPromille(value)}</span>;
}

export function PeopleLeaderboard({
  eventId,
  people,
  teams,
  highlightUserId,
  showPeak = false,
  compact = false,
  onSelect,
}: {
  eventId: string;
  people: LeaderboardEntry[];
  teams: Team[];
  highlightUserId?: string;
  showPeak?: boolean;
  /** For narrow columns: leaves out the total, the drink count and team badges. */
  compact?: boolean;
  /** Rows become buttons calling this instead of links, e.g. to stay in fullscreen. */
  onSelect?: (userId: string) => void;
}) {
  const { data: me } = useCurrentUser();
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  if (people.length === 0) {
    return <p className="text-sm text-muted-foreground">Ingen deltakere ennå.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">#</TableHead>
          <TableHead>Navn</TableHead>
          <TableHead className="text-right">Lukket</TableHead>
          {!compact && <TableHead className="hidden text-right sm:table-cell">Totalt</TableHead>}
          {!compact && <TableHead className="hidden text-right md:table-cell">Drinker</TableHead>}
          <TableHead className="text-right">Tempo</TableHead>
          <TableHead className="text-right">{showPeak ? "Topp ‰" : "‰"}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {people.map((p, i) => (
          <TableRow
            key={p.user.id}
            data-state={p.user.id === highlightUserId ? "selected" : undefined}
            // With onSelect (the projector view) the whole row is the target; the button inside keeps it reachable by keyboard.
            onClick={onSelect && p.user.id !== me?.id ? () => onSelect(p.user.id) : undefined}
            className={onSelect && p.user.id !== me?.id ? "cursor-pointer" : undefined}
          >
            <TableCell className="num font-medium">
              <Rank n={i + 1} />
            </TableCell>
            {/* max-w-0 + w-full lets the name column shrink so long names truncate. */}
            <TableCell className="w-full max-w-0">
              {p.user.id === me?.id ? (
                // Nothing links to your own page.
                <span className="flex min-w-0 items-center gap-2">
                  <PersonCell p={p} teamName={teamName} compact={compact} />
                </span>
              ) : onSelect ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(p.user.id);
                  }}
                  className="flex w-full min-w-0 items-center gap-2 text-left"
                >
                  <PersonCell p={p} teamName={teamName} compact={compact} />
                </button>
              ) : (
                <Link
                  to="/e/$eventId/u/$userId"
                  params={{ eventId, userId: p.user.id }}
                  className="flex min-w-0 items-center gap-2 hover:underline"
                >
                  <PersonCell p={p} teamName={teamName} compact={compact} />
                </Link>
              )}
            </TableCell>
            <TableCell className="num text-right font-semibold">{p.pointsClosed}</TableCell>
            {!compact && <TableCell className="num hidden text-right sm:table-cell">{p.pointsTotal}</TableCell>}
            {!compact && <TableCell className="num hidden text-right md:table-cell">{p.drinksClosed}</TableCell>}
            <TableCell className="num text-right">
              <Ahead value={p.ahead} />
            </TableCell>
            <TableCell className="num text-right">
              <Promille value={showPeak ? p.peakPromille : p.promille} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function PersonCell({
  p,
  teamName,
  compact,
}: {
  p: LeaderboardEntry;
  teamName: Map<string, string>;
  compact: boolean;
}) {
  return (
    <>
      <UserAvatar user={p.user} className="size-7 shrink-0" />
      <span className="min-w-0 truncate font-medium">{p.user.name}</span>
      {p.teamId && !compact && (
        <Badge variant="secondary" className="hidden max-w-40 lg:inline-flex">
          <span className="truncate">{teamName.get(p.teamId)}</span>
        </Badge>
      )}
    </>
  );
}

export function TeamLeaderboard({
  eventId,
  teams,
  highlightTeamId,
  onSelect,
}: {
  eventId: string;
  teams: TeamStanding[];
  highlightTeamId?: string | null;
  /** Rows become buttons calling this instead of links, e.g. to stay in fullscreen. */
  onSelect?: (teamId: string) => void;
}) {
  if (teams.length === 0) {
    return <p className="text-sm text-muted-foreground">Ingen team ennå.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">#</TableHead>
          <TableHead>Team</TableHead>
          <TableHead className="text-right">Lukket</TableHead>
          <TableHead className="text-right">Tempo</TableHead>
          <TableHead className="text-right">Score</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {teams.map((t, i) => (
          <TableRow
            key={t.team.id}
            data-state={t.team.id === highlightTeamId ? "selected" : undefined}
            onClick={onSelect ? () => onSelect(t.team.id) : undefined}
            className={onSelect ? "cursor-pointer" : undefined}
          >
            <TableCell className="num font-medium">
              <Rank n={i + 1} />
            </TableCell>
            <TableCell className="w-full max-w-0">
              {onSelect ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(t.team.id);
                  }}
                  className="block w-full truncate text-left font-medium"
                >
                  {t.team.name}
                </button>
              ) : (
                <Link
                  to="/e/$eventId/t/$teamId"
                  params={{ eventId, teamId: t.team.id }}
                  className="block truncate font-medium hover:underline"
                >
                  {t.team.name}
                </Link>
              )}
              <div className="mt-0.5 truncate text-xs text-muted-foreground">
                {t.team.members.map((m) => m.name).join(", ") || "Ingen medlemmer"}
              </div>
            </TableCell>
            <TableCell className="num text-right">{t.pointsClosed}</TableCell>
            <TableCell className="num text-right">
              <Ahead value={t.ahead} />
            </TableCell>
            <TableCell className="num text-right text-lg font-semibold">{t.score}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
