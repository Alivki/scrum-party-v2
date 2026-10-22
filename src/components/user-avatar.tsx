import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import type { PublicUser } from "~/lib/types";
import { cn, initials } from "~/lib/utils";

export function UserAvatar({
  user,
  className,
}: {
  user: Pick<PublicUser, "name" | "avatar">;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-8", className)}>
      {user.avatar ? <AvatarImage src={user.avatar} alt="" /> : null}
      <AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
    </Avatar>
  );
}
