import { Link, useMatch } from "@tanstack/react-router";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

export default function Header() {
	// Only pages that need a session know the Player.
	const player = useMatch({ from: "/_auth", shouldThrow: false })?.context
		.player;

	return (
		<header className="border-b">
			<div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 px-4 py-3">
				<Link
					to="/"
					className="font-heading focus-visible:ring-ring text-xl font-semibold tracking-tight outline-none focus-visible:ring-2"
				>
					Gardiens
				</Link>
				<div className="flex items-center gap-2">
					<ModeToggle />
					{player && <UserMenu email={player.email} />}
				</div>
			</div>
		</header>
	);
}
