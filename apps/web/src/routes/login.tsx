import { Frame } from "@gardiens/ui/components/frame";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import TitleLayout from "@/components/title-layout";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/login")({
	staticData: { bareShell: true },
	validateSearch: (search: Record<string, unknown>): { mode?: "signup" } =>
		search.mode === "signup" ? { mode: "signup" } : {},
	beforeLoad: async () => {
		const session = await authClient.getSession();
		if (session.data) {
			throw redirect({ to: "/dashboard" });
		}
	},
	component: RouteComponent,
});

function RouteComponent() {
	const { mode } = Route.useSearch();
	const navigate = useNavigate({ from: "/login" });
	const setMode = (next?: "signup") =>
		navigate({ search: next ? { mode: next } : {}, replace: true });

	return (
		<TitleLayout>
			<Frame variant="ornate" className="w-full max-w-md px-5 py-8 sm:px-8">
				{mode === "signup" ? (
					<SignUpForm onSwitchToSignIn={() => setMode()} />
				) : (
					<SignInForm onSwitchToSignUp={() => setMode("signup")} />
				)}
			</Frame>
		</TitleLayout>
	);
}
