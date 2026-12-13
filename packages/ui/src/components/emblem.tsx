import { cn } from "@gardiens/ui/lib/utils";
import type * as React from "react";

type EmblemProps = Omit<React.ComponentProps<"svg">, "children"> & {
  /**
   * `mark`: bold strokes for small sizes (top bar wordmark).
   * `full`: inner shield and finer strokes for large sizes (title screen).
   */
  variant?: "mark" | "full";
};

const SIZE = {
  mark: { width: 22, height: 26 },
  full: { width: 72, height: 84 },
} as const;

/** Gardiens emblem: a shield bearing a key. Decorative, pair it with a text label. */
function Emblem({ variant = "mark", className, ...props }: EmblemProps) {
  const full = variant === "full";
  const key = full ? 3 : 5;
  return (
    <svg
      aria-hidden="true"
      className={cn("shrink-0", className)}
      data-slot="emblem"
      data-variant={variant}
      fill="none"
      strokeLinecap="round"
      viewBox="0 0 72 84"
      {...SIZE[variant]}
      {...props}
    >
      <path
        d="M36 3 67 14v24c0 21-13 36-31 43C18 74 5 59 5 38V14z"
        stroke="var(--gold)"
        strokeLinejoin="round"
        strokeWidth={full ? 2.5 : 5}
      />
      {full && (
        <path
          d="M36 13 58 21v17c0 15-9 26-22 31-13-5-22-16-22-31V21z"
          stroke="var(--gold-dim)"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
      )}
      <circle
        cx="36"
        cy="30"
        r="6.5"
        stroke="var(--gold-hi)"
        strokeWidth={key}
      />
      <path
        d="M36 36.5V60M36 53h8M36 59.5h6"
        stroke="var(--gold-hi)"
        strokeWidth={key}
      />
    </svg>
  );
}

export { Emblem };
