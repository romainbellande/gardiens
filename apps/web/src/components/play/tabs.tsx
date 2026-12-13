import { cn } from "@gardiens/ui/lib/utils";
import type { ReactNode } from "react";

export type TabSpec<T extends string> = {
	id: T;
	label: string;
	/** A dot on the tab: something new happened there. */
	badge?: boolean;
};

/** A row of tabs; the caller renders the matching panel with `role="tabpanel"`. */
export function TabList<T extends string>({
	label,
	tabs,
	value,
	onChange,
	className,
}: {
	label: string;
	tabs: TabSpec<T>[];
	value: T;
	onChange: (id: T) => void;
	className?: string;
}) {
	return (
		<div
			role="tablist"
			aria-label={label}
			className={cn("flex gap-1", className)}
		>
			{tabs.map((t) => (
				<button
					key={t.id}
					type="button"
					role="tab"
					id={`tab-${t.id}`}
					aria-selected={t.id === value}
					aria-controls={`panel-${t.id}`}
					onClick={() => onChange(t.id)}
					className={cn(
						"font-display min-h-11 flex-1 border-b-2 px-3 tracking-wide",
						t.id === value
							? "border-gold-hi text-gold-hi"
							: "text-muted-foreground border-transparent",
					)}
				>
					{t.label}
					{t.badge && (
						<span role="img" aria-label="nouveau" className="text-gold-hi ml-1">
							●
						</span>
					)}
				</button>
			))}
		</div>
	);
}

export function TabPanel({
	id,
	children,
	className,
}: {
	id: string;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div
			role="tabpanel"
			id={`panel-${id}`}
			aria-labelledby={`tab-${id}`}
			className={className}
		>
			{children}
		</div>
	);
}
