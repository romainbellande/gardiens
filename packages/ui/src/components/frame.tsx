import { cn } from "@gardiens/ui/lib/utils";
import type * as React from "react";

type FrameProps = React.ComponentProps<"div"> & {
  /** `ornate` is for showcase surfaces only; `restrained` is the default. */
  variant?: "ornate" | "restrained";
};

const CORNERS = [
  { key: "tl", className: "-top-[7px] -left-[7px]" },
  { key: "tr", className: "-top-[7px] -right-[7px] -scale-x-100" },
  { key: "bl", className: "-bottom-[7px] -left-[7px] -scale-y-100" },
  { key: "br", className: "-right-[7px] -bottom-[7px] -scale-100" },
];

function CornerOrnament({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("frame-corner", className)}
      data-slot="frame-corner"
      fill="none"
      viewBox="0 0 40 40"
    >
      <path
        d="M3 37V15C3 8 8 3 15 3h22"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M9 37V19c0-6 4-10 10-10h18"
        stroke="var(--gold-dim)"
        strokeWidth="1"
      />
      <path d="M9 3.5l2.5 2.5L9 8.5 6.5 6z" fill="var(--gold-hi)" />
      <circle cx="9" cy="9" fill="var(--gold-hi)" r="1.6" />
    </svg>
  );
}

function Corners() {
  return CORNERS.map((c) => (
    <CornerOrnament className={c.className} key={c.key} />
  ));
}

function Frame({
  variant = "restrained",
  className,
  children,
  ...props
}: FrameProps) {
  const ornate = variant === "ornate";
  return (
    <div
      data-slot="frame"
      data-variant={variant}
      className={cn(ornate ? "frame-ornate" : "frame-restrained", className)}
      {...props}
    >
      {ornate && <Corners />}
      {children}
    </div>
  );
}

type ParchmentProps = React.ComponentProps<"article"> & {
  /** `ornate` (darkened rim, stronger grain, gilded corners) is for showcase
   * surfaces only. */
  variant?: "ornate" | "restrained";
};

/** Reading surface: ink on parchment, oxblood accent, dark focus ring. */
function Parchment({
  variant = "restrained",
  className,
  children,
  ...props
}: ParchmentProps) {
  const ornate = variant === "ornate";
  return (
    <article
      data-slot="parchment"
      data-variant={variant}
      className={cn("parchment", ornate && "parchment-ornate", className)}
      {...props}
    >
      {ornate && <Corners />}
      {children}
    </article>
  );
}

export { Frame, Parchment };
