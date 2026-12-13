import { cn } from "@gardiens/ui/lib/utils";
import type * as React from "react";

type EmblemProps = Omit<React.ComponentProps<"svg">, "children">;

/** Gardiens emblem: a shield bearing a key. Decorative, pair it with a text label. */
function Emblem({ className, ...props }: EmblemProps) {
  return (
    <svg
      aria-hidden="true"
      className={cn("shrink-0", className)}
      data-slot="emblem"
      fill="none"
      height={26}
      strokeLinecap="round"
      viewBox="0 0 72 84"
      width={22}
      {...props}
    >
      <path
        d="M36 3 67 14v24c0 21-13 36-31 43C18 74 5 59 5 38V14z"
        stroke="var(--gold)"
        strokeLinejoin="round"
        strokeWidth={5}
      />
      <circle cx="36" cy="30" r="6.5" stroke="var(--gold-hi)" strokeWidth={5} />
      <path
        d="M36 36.5V60M36 53h8M36 59.5h6"
        stroke="var(--gold-hi)"
        strokeWidth={5}
      />
    </svg>
  );
}

export { Emblem };
