import { cn } from "@gardiens/ui/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("bg-gold-dim/30 animate-pulse rounded-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
