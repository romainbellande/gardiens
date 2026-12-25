import { Button } from "@gardiens/ui/components/button";
import { Input } from "@gardiens/ui/components/input";
import { Label } from "@gardiens/ui/components/label";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import z from "zod";

import { authClient } from "@/lib/auth-client";

const credentialsSchema = z.object({
	email: z.email("Saisissez une adresse e-mail valide."),
	password: z.string().min(1, "Saisissez votre mot de passe."),
});

const FIELDS = [
	{
		name: "email",
		label: "Adresse e-mail",
		type: "email",
		autoComplete: "username",
	},
	{
		name: "password",
		label: "Mot de passe",
		type: "password",
		autoComplete: "current-password",
	},
] as const;

/** Signs in and returns what to tell the Player when it did not work. */
async function signIn(credentials: z.infer<typeof credentialsSchema>) {
	const { error } = await authClient.signIn
		.email(credentials)
		.catch(() => ({ error: { status: 0 } }));
	if (!error) return null;
	if (error.status === 401) return "Adresse e-mail ou mot de passe incorrect.";
	if (error.status === 429)
		return "Trop de tentatives. Patientez un instant avant de réessayer.";
	return "La connexion n’a pas abouti. Vérifiez votre réseau, puis réessayez.";
}

export default function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
	const [failure, setFailure] = useState<string | null>(null);

	const form = useForm({
		defaultValues: { email: "", password: "" },
		validators: { onSubmit: credentialsSchema },
		canSubmitWhenInvalid: true,
		onSubmitInvalid: ({ formApi }) => {
			setFailure(null);
			const invalid = FIELDS.find(
				({ name }) => formApi.getFieldMeta(name)?.errors.length,
			);
			if (invalid) document.getElementById(invalid.name)?.focus();
		},
		onSubmit: async ({ value }) => {
			setFailure(null);
			const message = await signIn(value);
			if (message) setFailure(message);
			else onSignedIn();
		},
	});

	return (
		<form
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				form.handleSubmit();
			}}
			className="flex flex-col gap-5"
		>
			{FIELDS.map(({ name, label, type, autoComplete }) => (
				<form.Field key={name} name={name}>
					{(field) => {
						const error = field.state.meta.errors[0]?.message;
						return (
							<div className="flex flex-col gap-2">
								<Label htmlFor={name}>{label}</Label>
								<Input
									id={name}
									name={name}
									type={type}
									autoComplete={autoComplete}
									value={field.state.value}
									onBlur={field.handleBlur}
									onChange={(event) => field.handleChange(event.target.value)}
									aria-invalid={error ? true : undefined}
									aria-describedby={error ? `${name}-error` : undefined}
								/>
								{error && (
									<p id={`${name}-error`} className="text-destructive text-sm">
										{error}
									</p>
								)}
							</div>
						);
					}}
				</form.Field>
			))}

			{failure && (
				<p role="alert" className="text-destructive">
					{failure}
				</p>
			)}

			<form.Subscribe selector={(state) => state.isSubmitting}>
				{(isSubmitting) => (
					<Button
						type="submit"
						size="lg"
						disabled={isSubmitting}
						focusableWhenDisabled
					>
						{isSubmitting ? "Connexion…" : "Se connecter"}
					</Button>
				)}
			</form.Subscribe>
		</form>
	);
}
