import { Button } from "@gardiens/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@gardiens/ui/components/dropdown-menu";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";

import { authClient } from "@/lib/auth-client";

type Props = { user: { name: string; email: string } };

/** Framed user menu of the top bar: name ▾ → email, « Déconnexion ». */
export default function UserMenu({ user }: Props) {
	const navigate = useNavigate();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button
						variant="outline"
						size="sm"
						className="border-gold-dim text-gold-hi min-w-0 px-2 sm:px-2.5"
					/>
				}
			>
				<span className="max-w-[4rem] truncate sm:max-w-[12rem]">
					{user.name}
				</span>
				<ChevronDownIcon aria-hidden="true" />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				sideOffset={10}
				className="w-auto max-w-[calc(100vw-1.5rem)] min-w-60 p-1.5"
			>
				<DropdownMenuGroup>
					<DropdownMenuLabel className="break-all">
						{user.email}
					</DropdownMenuLabel>
				</DropdownMenuGroup>
				<DropdownMenuSeparator className="mx-0 my-1" />
				<DropdownMenuItem
					variant="destructive"
					className="text-base"
					onClick={() => {
						authClient.signOut({
							fetchOptions: {
								onSuccess: () => {
									navigate({ to: "/" });
								},
							},
						});
					}}
				>
					Déconnexion
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
