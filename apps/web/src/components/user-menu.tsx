import { Button } from "@gardiens/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@gardiens/ui/components/dropdown-menu";
import { useNavigate } from "@tanstack/react-router";
import { UserRound } from "lucide-react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { markSignedOut } from "@/lib/session";

export default function UserMenu({ email }: { email: string }) {
	const navigate = useNavigate();

	async function signOut() {
		// Without a network the client throws instead of returning an error.
		const { error } = await authClient
			.signOut()
			.catch(() => ({ error: { status: 0 } }));
		if (error) {
			toast.error("La déconnexion a échoué. Réessayez.");
			return;
		}
		markSignedOut();
		await navigate({ to: "/login" });
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={<Button variant="ghost" size="icon" aria-label="Mon compte" />}
			>
				<UserRound aria-hidden className="size-5" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-auto max-w-72">
				<DropdownMenuGroup>
					<DropdownMenuLabel className="break-words">{email}</DropdownMenuLabel>
					<DropdownMenuItem onClick={signOut}>Se déconnecter</DropdownMenuItem>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
