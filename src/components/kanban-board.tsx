import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleEllipsis,
  CircleSlash,
  Lock,
  MoreHorizontal,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import * as React from "react";
import { IssueForm } from "~/components/issue-form";
import { UserAvatar } from "~/components/user-avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { deleteIssue, moveIssue } from "~/lib/fns/issues";
import { BOARD_KEYS, q } from "~/lib/queries";
import type { Issue, IssueStatus, IssueWithUser } from "~/lib/types";
import { ISSUE_STATUSES, STATUS_LABEL } from "~/lib/types";
import { boardLockMessage, doneLockMessage, issueDoneLockMessage, issueMoveLockMessage, issueSprintId, type SprintWindow } from "~/lib/sprint";
import { cn, errorMessage } from "~/lib/utils";

interface Props {
  eventId: string;
  issues: IssueWithUser[];
  /** Who can drag and edit. Null makes the board read-only. */
  currentUserId?: string | null;
  showOwner?: boolean;
  /** Admins can delete anyone's issue. */
  isAdmin?: boolean;
  /** Why issues can't be moved into or out of Ferdig right now, if they can't. */
  doneLockedReason?: string | null;
}

// Shape tells the statuses apart; only "in progress" and "blocked" get colour.
const STATUS_ICON: Record<IssueStatus, { icon: LucideIcon; className: string }> = {
  todo: { icon: CircleDashed, className: "text-muted-foreground" },
  in_progress: { icon: CircleDot, className: "text-signal" },
  blocked: { icon: CircleSlash, className: "text-destructive" },
  review: { icon: CircleEllipsis, className: "text-foreground" },
  done: { icon: CircleCheck, className: "text-muted-foreground" },
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Prefer what's under the pointer, so empty columns can receive drops.
const collision: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  return pointer.length > 0 ? pointer : rectIntersection(args);
};

export function KanbanBoard({
  eventId,
  issues,
  currentUserId = null,
  showOwner = false,
  isAdmin = false,
  doneLockedReason = null,
}: Props) {
  const qc = useQueryClient();
  const view = useQuery(q.event(eventId));
  // Which sprint each card counts in, when the event has sprints.
  const sprintOf = React.useMemo(() => {
    if (!view.data?.hasSprints) return null;
    const sprints = view.data.sprints;
    const names = new Map(sprints.map((s) => [s.id, s.name]));
    return (issue: Issue) => names.get(issueSprintId(issue, sprints, Date.now())) ?? null;
  }, [view.data]);
  // Before the event starts nothing moves; the parent re-renders every second, so this stays current.
  // Admins can move anything at any time, so none of the locks apply to them.
  const boardLocked = !isAdmin && view.data ? boardLockMessage(view.data.event, Date.now()) || null : null;
  /** Why this card can't move at all right now, or null if it can. */
  const moveLockOf = (issue: Issue) =>
    isAdmin
      ? null
      : (boardLocked ?? (view.data ? issueMoveLockMessage(issue, view.data.sprints, Date.now()) || null : null));
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<Issue | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<IssueWithUser | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [local, setLocal] = React.useState(issues);

  React.useEffect(() => setLocal(issues), [issues]);
  React.useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const refresh = () => {
    for (const key of BOARD_KEYS) qc.invalidateQueries({ queryKey: key });
  };

  const move = useMutation({
    mutationFn: (d: { id: string; status: IssueStatus; position: number }) => moveIssue({ data: d }),
    onError: (e) => {
      setNotice(errorMessage(e));
      setLocal(issues);
    },
    onSettled: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteIssue({ data: { id } }),
    onError: (e) => setNotice(errorMessage(e)),
    onSettled: refresh,
  });

  const byStatus = React.useMemo(() => {
    const map: Record<IssueStatus, IssueWithUser[]> = {
      todo: [],
      in_progress: [],
      blocked: [],
      review: [],
      done: [],
    };
    [...local]
      .sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
      .forEach((i) => map[i.status].push(i));
    return map;
  }, [local]);

  const findContainer = (id: string): IssueStatus | null =>
    ISSUE_STATUSES.includes(id as IssueStatus)
      ? (id as IssueStatus)
      : (local.find((i) => i.id === id)?.status ?? null);

  /** Players move their own cards; admins move anyone's. */
  const isMine = (id: string) =>
    !!currentUserId && (isAdmin || local.find((i) => i.id === id)?.userId === currentUserId);

  /**
   * False (with a notice) when the move would close or re-open an issue while
   * that's locked, or close one planned for a sprint that hasn't started.
   */
  function allowed(issue: Issue, from: IssueStatus, to: IssueStatus) {
    const moveLocked = moveLockOf(issue);
    if (moveLocked) {
      setNotice(moveLocked);
      return false;
    }
    if (isAdmin || (from === "done") === (to === "done")) return true;
    const reason =
      doneLockedReason ?? (view.data ? issueDoneLockMessage(issue, view.data.sprints, Date.now()) || null : null);
    if (reason) {
      setNotice(reason);
      return false;
    }
    return true;
  }

  function onDragStart(e: DragStartEvent) {
    const id = String(e.active.id);
    const issue = local.find((i) => i.id === id);
    if (!issue || moveLockOf(issue)) return;
    if (isMine(id)) setActiveId(id);
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null);
    const { active, over } = e;
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    if (!isMine(id)) return;
    const from = findContainer(id);
    const to = findContainer(overId);
    const issue = local.find((i) => i.id === id);
    if (!from || !to || !issue || !allowed(issue, from, to)) return;

    let position: number;
    if (from === to) {
      const col = byStatus[from];
      const oldIndex = col.findIndex((i) => i.id === id);
      const newIndex = col.findIndex((i) => i.id === overId);
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;
      const reordered = arrayMove(col, oldIndex, newIndex);
      setLocal((prev) => [
        ...prev.filter((i) => i.status !== from),
        ...reordered.map((it, idx) => ({ ...it, position: idx })),
      ]);
      position = newIndex;
    } else {
      const dest = byStatus[to];
      const overIdx = dest.findIndex((i) => i.id === overId);
      position = overIdx === -1 ? dest.length : overIdx;
      setLocal((prev) => prev.map((i) => (i.id === id ? { ...i, status: to, position } : i)));
    }
    move.mutate({ id, status: to, position });
  }

  function moveTo(issue: IssueWithUser, status: IssueStatus) {
    if (issue.status === status || !allowed(issue, issue.status, status)) return;
    const position = byStatus[status].length;
    setLocal((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status, position } : i)));
    move.mutate({ id: issue.id, status, position });
  }

  const active = activeId ? local.find((i) => i.id === activeId) : null;
  const ctx = { eventId, currentUserId, showOwner, isAdmin, doneLockedReason, boardLocked, moveLockOf, onEdit: setEditing, moveTo, sprintOf };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
    >
      {notice && (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
          <Lock className="size-3.5 shrink-0 text-muted-foreground" />
          {notice}
        </p>
      )}
      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[900px] grid-cols-5 gap-3">
          {ISSUE_STATUSES.map((status) => (
            <Column
              key={status}
              status={status}
              issues={byStatus[status]}
              locked={status === "done" && !!doneLockedReason && !isAdmin}
              onRequestDelete={setPendingDelete}
              {...ctx}
            />
          ))}
        </div>
      </div>
      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Slette issue?</AlertDialogTitle>
            <AlertDialogDescription>
              «{pendingDelete?.title}» forsvinner fra boardet og burndown. Kan ikke angres.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Behold</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) remove.mutate(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Slett
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Endre issue</DialogTitle>
          </DialogHeader>
          {editing && <IssueForm eventId={eventId} initial={editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <DragOverlay dropAnimation={null}>
        {active ? <IssueCard issue={active} {...ctx} dragging /> : null}
      </DragOverlay>
    </DndContext>
  );
}

type Ctx = {
  eventId: string;
  currentUserId: string | null;
  showOwner: boolean;
  isAdmin: boolean;
  doneLockedReason: string | null;
  /** Set while the event hasn't started: no card can move. */
  boardLocked: string | null;
  /** Why a card can't move at all right now (board locked, or its sprint hasn't started). */
  moveLockOf: (i: Issue) => string | null;
  onEdit: (i: Issue) => void;
  sprintOf: ((i: Issue) => string | null) | null;
  moveTo: (issue: IssueWithUser, status: IssueStatus) => void;
};

function Column({
  status,
  issues,
  locked,
  onRequestDelete,
  ...ctx
}: Ctx & {
  status: IssueStatus;
  issues: IssueWithUser[];
  locked: boolean;
  onRequestDelete: (i: IssueWithUser) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const points = issues.reduce((s, i) => s + i.storyPoints, 0);
  const { icon: Icon, className: iconClass } = STATUS_ICON[status];
  return (
    <div className="flex flex-col rounded-lg bg-muted/60">
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <Icon className={cn("size-4", iconClass)} aria-hidden />
          {STATUS_LABEL[status]}
          <span className="num text-xs font-normal text-muted-foreground">{issues.length}</span>
          {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Låst" />}
        </h3>
        <span className="num text-xs text-muted-foreground">{points} SP</span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          "flex max-h-[26rem] min-h-32 flex-1 flex-col gap-1.5 overflow-y-auto rounded-b-lg p-1.5 transition-colors duration-150",
          isOver && "bg-signal-soft",
        )}
      >
        <SortableContext items={issues.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          {issues.length === 0 ? (
            <p className="m-1 rounded-md border border-dashed py-6 text-center text-xs text-muted-foreground">
              {status === "done" ? "Ingenting levert ennå" : "Tom"}
            </p>
          ) : (
            issues.map((issue) => (
              <SortableIssue key={issue.id} issue={issue} onRequestDelete={onRequestDelete} {...ctx} />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  );
}

function SortableIssue({
  issue,
  onRequestDelete,
  ...ctx
}: Ctx & { issue: IssueWithUser; onRequestDelete: (i: IssueWithUser) => void }) {
  const canDrag =
    !!ctx.currentUserId && (ctx.isAdmin || ctx.currentUserId === issue.userId) && !ctx.moveLockOf(issue);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: issue.id,
    disabled: !canDrag,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
      }}
      {...(canDrag ? { ...attributes, ...listeners } : {})}
    >
      <IssueCard issue={issue} onRequestDelete={onRequestDelete} {...ctx} />
    </div>
  );
}

function IssueCard({
  issue,
  eventId,
  currentUserId,
  showOwner,
  isAdmin,
  onEdit,
  moveTo,
  sprintOf,
  boardLocked,
  moveLockOf,
  onRequestDelete,
  dragging,
}: Ctx & {
  issue: IssueWithUser;
  onRequestDelete?: (i: IssueWithUser) => void;
  dragging?: boolean;
}) {
  const isOwn = currentUserId === issue.userId;
  const canMove = (isOwn || isAdmin) && !moveLockOf(issue);
  const moveLock = moveLockOf(issue);
  const isDone = issue.status === "done";
  const canEdit = isOwn || isAdmin;
  const canDelete = (isOwn || isAdmin) && !!onRequestDelete;
  const hasMenu = !dragging && (isOwn || canEdit || canDelete);

  return (
    <div
      className={cn(
        "rounded-md border bg-card p-2.5 text-card-foreground transition-colors duration-150",
        canMove && "cursor-grab touch-manipulation hover:border-input",
        dragging && "cursor-grabbing border-signal shadow-lg shadow-black/40",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className={cn("min-w-0 flex-1 text-[0.9375rem] leading-snug font-semibold", isDone && "text-muted-foreground")}>
          {issue.title}
        </p>
        <span
          className={cn(
            "num shrink-0 rounded-sm px-1.5 py-0.5 text-xs font-semibold",
            isDone ? "bg-secondary text-muted-foreground" : "bg-primary text-primary-foreground",
          )}
          title={`${issue.storyPoints} story points`}
        >
          {issue.storyPoints} SP
        </span>
      </div>
      {/* The title is often just the drink's name; only repeat it when it says something new. */}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-foreground/75 tabular-nums">
        {!sameName(issue.title, issue.drinkName) && (
          <>
            <span className="truncate">{issue.drinkName}</span>
            <span aria-hidden className="text-muted-foreground/60">·</span>
          </>
        )}
        <span>{issue.drinkSizeMl} ml</span>
        <span aria-hidden className="text-muted-foreground/60">·</span>
        <span>{issue.alcoholPercent} %</span>
        {sprintOf && (
          <>
            <span aria-hidden className="text-muted-foreground/60">·</span>
            <span className="flex items-center gap-1 text-muted-foreground" title={moveLock ?? undefined}>
              {moveLock && !boardLocked && <Lock className="size-3" aria-label="Låst" />}
              {sprintOf(issue)}
            </span>
          </>
        )}
      </p>
      {(showOwner || hasMenu) && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          {showOwner && issue.user.id === currentUserId ? (
            <span className="flex min-w-0 items-center gap-1.5 text-xs">
              <UserAvatar user={issue.user} className="size-5" />
              <span className="truncate">{issue.user.name}</span>
            </span>
          ) : showOwner ? (
            <Link
              to="/e/$eventId/u/$userId"
              params={{ eventId, userId: issue.user.id }}
              onPointerDown={(e) => e.stopPropagation()}
              className="flex min-w-0 items-center gap-1.5 text-xs hover:underline"
            >
              <UserAvatar user={issue.user} className="size-5" />
              <span className="truncate">{issue.user.name}</span>
            </Link>
          ) : (
            <span />
          )}
          {hasMenu && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-my-1 -mr-1.5 size-8 text-muted-foreground hover:text-foreground"
                  aria-label="Flytt, endre eller slett"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canMove && (
                  <>
                    <DropdownMenuLabel>Flytt til</DropdownMenuLabel>
                    {ISSUE_STATUSES.filter((s) => s !== issue.status).map((s) => {
                      const { icon: Icon, className } = STATUS_ICON[s];
                      return (
                        <DropdownMenuItem key={s} onSelect={() => moveTo(issue, s)}>
                          <Icon className={className} aria-hidden />
                          {STATUS_LABEL[s]}
                        </DropdownMenuItem>
                      );
                    })}
                    <DropdownMenuSeparator />
                  </>
                )}
                {canEdit && (
                  <DropdownMenuItem onSelect={() => onEdit(issue)}>
                    <Pencil aria-hidden />
                    Endre issue
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem variant="destructive" onSelect={() => onRequestDelete!(issue)}>
                    <Trash2 aria-hidden />
                    Slett issue
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  );
}

/** The reason Ferdig is locked at `now`, or null while a sprint is running. */
export function doneLockReason(sprints: SprintWindow[], now: number | null) {
  if (now === null) return null;
  return doneLockMessage(sprints, now) || null;
}
