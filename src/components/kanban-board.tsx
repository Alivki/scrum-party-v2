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
import { Lock, MoreHorizontal } from "lucide-react";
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
import { Badge } from "~/components/ui/badge";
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
import { doneLockMessage, issueSprintId, type SprintWindow } from "~/lib/sprint";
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

  const isMine = (id: string) =>
    !!currentUserId && local.find((i) => i.id === id)?.userId === currentUserId;

  /** False (with a notice) when the move would close or re-open an issue while that's locked. */
  function allowed(from: IssueStatus, to: IssueStatus) {
    if (doneLockedReason && (from === "done") !== (to === "done")) {
      setNotice(doneLockedReason);
      return false;
    }
    return true;
  }

  function onDragStart(e: DragStartEvent) {
    const id = String(e.active.id);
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
    if (!from || !to || !allowed(from, to)) return;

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
    if (issue.status === status || !allowed(issue.status, status)) return;
    const position = byStatus[status].length;
    setLocal((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status, position } : i)));
    move.mutate({ id: issue.id, status, position });
  }

  const active = activeId ? local.find((i) => i.id === activeId) : null;
  const ctx = { eventId, currentUserId, showOwner, isAdmin, doneLockedReason, onEdit: setEditing, moveTo, sprintOf };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
    >
      {notice && (
        <p role="status" className="mb-3 rounded-md border px-3 py-2 text-sm">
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
              locked={status === "done" && !!doneLockedReason}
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
  return (
    <div className="flex flex-col rounded-lg border bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium">
          {STATUS_LABEL[status]}
          {locked && <Lock className="size-3.5 text-muted-foreground" aria-label="Låst" />}
        </h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {issues.length} · {points}p
        </span>
      </div>
      <div
        ref={setNodeRef}
        className={cn("flex max-h-[26rem] min-h-32 flex-1 flex-col gap-2 overflow-y-auto p-2", isOver && "bg-muted")}
      >
        <SortableContext items={issues.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          {issues.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">Tom</p>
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
  const isOwn = ctx.currentUserId === issue.userId;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: issue.id,
    disabled: !isOwn,
  });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
      }}
      {...(isOwn ? { ...attributes, ...listeners } : {})}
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
  onRequestDelete,
  dragging,
}: Ctx & {
  issue: IssueWithUser;
  onRequestDelete?: (i: IssueWithUser) => void;
  dragging?: boolean;
}) {
  const isOwn = currentUserId === issue.userId;
  const isDone = issue.status === "done";
  const canEdit = isOwn || isAdmin;
  const canDelete = (isOwn || isAdmin) && !!onRequestDelete;
  const hasMenu = !dragging && (isOwn || canEdit || canDelete);

  return (
    <div
      className={cn(
        "rounded-md border bg-card p-2.5 text-card-foreground shadow-xs",
        isOwn && "cursor-grab touch-manipulation",
        dragging && "shadow-md",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cn("min-w-0 flex-1 text-sm font-medium leading-snug", isDone && "text-muted-foreground line-through")}>
          {issue.title}
        </p>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{issue.storyPoints}p</span>
      </div>
      <p className="mt-1 truncate text-xs text-muted-foreground">
        {issue.drinkName} · {issue.drinkSizeMl} ml · {issue.alcoholPercent}%
      </p>
      {sprintOf && (
        <Badge variant="outline" className="mt-1.5 text-[10px]">
          {sprintOf(issue)}
        </Badge>
      )}
      {(showOwner || hasMenu) && (
        <div className="mt-2 flex items-center justify-between gap-2">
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
                  className="size-6"
                  aria-label="Valg"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {isOwn && (
                  <>
                    <DropdownMenuLabel>Flytt til</DropdownMenuLabel>
                    {ISSUE_STATUSES.filter((s) => s !== issue.status).map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => moveTo(issue, s)}>
                        {STATUS_LABEL[s]}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                  </>
                )}
                {canEdit && <DropdownMenuItem onSelect={() => onEdit(issue)}>Endre</DropdownMenuItem>}
                {canDelete && (
                  <DropdownMenuItem variant="destructive" onSelect={() => onRequestDelete!(issue)}>
                    Slett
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
