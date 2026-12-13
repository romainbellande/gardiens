import { buttonVariants } from "@gardiens/ui/components/button";
import { Emblem } from "@gardiens/ui/components/emblem";
import { Frame } from "@gardiens/ui/components/frame";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";

import TitleLayout from "@/components/title-layout";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/")({
	staticData: { bareShell: true },
	beforeLoad: async () => {
		const session = await authClient.getSession();
		if (session.data) {
			throw redirect({ to: "/dashboard" });
		}
	},
	component: HomeComponent,
});

function HomeComponent() {
	return (
		<TitleLayout>
			<Frame
				variant="ornate"
				className="flex w-full max-w-md flex-col items-center gap-5 px-6 py-10 text-center sm:px-10"
			>
				<Emblem className="h-[84px] w-[72px]" />
				<h1 className="gilt text-3xl tracking-[0.18em] sm:text-4xl sm:tracking-[0.28em]">
					GARDIENS
				</h1>
				<p className="text-muted-foreground font-serif text-lg italic">
					Le récit s'écrit à plusieurs mains.
				</p>
				<div className="mt-2 flex w-full flex-col gap-3">
					<Link
						to="/login"
						search={{}}
						className={buttonVariants({ size: "lg" })}
					>
						Se connecter
					</Link>
					<Link
						to="/login"
						search={{ mode: "signup" }}
						className={buttonVariants({ size: "lg", variant: "outline" })}
					>
						Créer un compte
					</Link>
				</div>
			</Frame>
		</TitleLayout>
	);
}
