import { PlusCircle } from "lucide-react";
import { useState } from "react";
import { IssueForm } from "~/components/issue-form";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";

export function NewIssueButton({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <PlusCircle />
          Ny issue
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ny issue</DialogTitle>
          <DialogDescription>Poeng regnes ut fra alkoholmengden.</DialogDescription>
        </DialogHeader>
        <IssueForm eventId={eventId} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
