import { Frame } from "@gardiens/ui/components/frame";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import TitleLayout from "@/components/title-layout";
import { redirectIfSignedIn } from "@/lib/redirect-if-signed-in";

export const Route = createFileRoute("/login")({
	staticData: { bareShell: true },
	validateSearch: (search: Record<string, unknown>): { mode?: "signup" } =>
		search.mode === "signup" ? { mode: "signup" } : {},
	beforeLoad: redirectIfSignedIn,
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
