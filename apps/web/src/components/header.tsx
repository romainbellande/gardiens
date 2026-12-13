import { Emblem } from "@gardiens/ui/components/emblem";
import { Skeleton } from "@gardiens/ui/components/skeleton";
import { cn } from "@gardiens/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { authClient } from "@/lib/auth-client";

import UserMenu from "./user-menu";

/**
 * Persistent shell: emblem and wordmark (to the hub), the legal link (always
 * visible, issue #32) and the user menu. Logged out, only the wordmark and the
 * legal link remain.
 */
export default function Header({ compact = false }: { compact?: boolean }) {
	const { data: session, isPending } = authClient.useSession();

	return (
		<header
			data-compact={compact}
			className={cn(
				"leather border-border flex items-center justify-between gap-2.5 border-b px-2.5 sm:gap-4 sm:px-5",
				compact ? "h-[42px]" : "h-14",
			)}
		>
			<Link
				to={session ? "/dashboard" : "/"}
				className="flex shrink-0 items-center gap-1.5 rounded-sm no-underline sm:gap-2.5"
			>
				<Emblem className={compact ? "h-[22px] w-[19px]" : undefined} />
				<span
					className={cn(
						"font-display text-gold-hi font-bold tracking-[0.1em] sm:tracking-[0.28em]",
						compact
							? "text-[0.9rem] sm:text-[0.95rem]"
							: "text-[0.9rem] sm:text-[1.15rem]",
						// After the font sizes: tailwind-merge drops a leading-*
						// that precedes a text-* size.
						"leading-none",
					)}
				>
					GARDIENS
				</span>
			</Link>
			<div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
				<Link
					to="/legal"
					className="text-muted-foreground hover:text-gold-hi shrink-0 rounded-sm text-xs leading-[1.15] whitespace-nowrap no-underline hover:underline sm:text-sm"
				>
					{/* Two lines on phones: it stays inside the 42px compact bar and
					    leaves room for the user's name. */}
					<span className="block sm:inline">À propos /</span> Mentions légales
				</Link>
				{isPending ? (
					<Skeleton className="h-7 w-20" />
				) : (
					session && <UserMenu user={session.user} />
				)}
			</div>
		</header>
	);
}
