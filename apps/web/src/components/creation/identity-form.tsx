import { BACKSTORY_MAX_LENGTH } from "@gardiens/api/character";
import { Input } from "@gardiens/ui/components/input";
import { Label } from "@gardiens/ui/components/label";
import { Textarea } from "@gardiens/ui/components/textarea";
import { cn } from "@gardiens/ui/lib/utils";
import { useState } from "react";

import { checkIdentity } from "@/lib/character-draft";
import { formatNumber } from "@/lib/format";
import type { StepFormProps } from "./step-form";

/** The name and backstory, in the Player's own words. */
export function IdentityForm({ draft, save, onDone, actions }: StepFormProps) {
	const [identity, setIdentity] = useState({
		name: draft.name,
		backstory: draft.backstory,
	});
	const [errors, setErrors] = useState<ReturnType<typeof checkIdentity>>({});
	const length = identity.backstory.trim().length;

	const change = (changes: Partial<typeof identity>) => {
		setIdentity({ ...identity, ...changes });
		setErrors({ ...errors, ...blank(changes) });
		save(changes);
	};

	return (
		<form
			noValidate
			className="flex flex-col gap-8"
			onSubmit={(event) => {
				event.preventDefault();
				const found = checkIdentity(identity);
				setErrors(found);
				const [first] = Object.keys(found);
				if (first) document.getElementById(first)?.focus();
				else onDone();
			}}
		>
			<div className="flex flex-col gap-2">
				<Label htmlFor="name" className="text-base">
					Nom de votre personnage
				</Label>
				<Input
					id="name"
					// Its own name, so that browsers do not suggest the Player's.
					name="character-name"
					autoComplete="off"
					value={identity.name}
					onChange={(event) => change({ name: event.target.value })}
					aria-required
					aria-invalid={errors.name ? true : undefined}
					aria-describedby={errors.name && "name-error"}
				/>
				{errors.name && (
					<p id="name-error" className="text-destructive">
						{errors.name}
					</p>
				)}
			</div>
			<div className="flex flex-col gap-2">
				<Label htmlFor="backstory" className="text-base">
					Son passé
				</Label>
				<p
					id="backstory-hint"
					className="text-muted-foreground max-w-measure text-base/relaxed"
				>
					Une famille, une dette, une peur, quelqu’un à retrouver : quelques
					phrases suffisent.
				</p>
				<Textarea
					id="backstory"
					name="backstory"
					value={identity.backstory}
					onChange={(event) => change({ backstory: event.target.value })}
					aria-required
					aria-invalid={errors.backstory ? true : undefined}
					aria-describedby={cn(
						errors.backstory && "backstory-error",
						"backstory-hint backstory-length",
					)}
					className="min-h-56 px-4 py-3 font-serif text-lg/relaxed"
				/>
				<p
					id="backstory-length"
					className={cn(
						"text-muted-foreground tabular-nums",
						length > BACKSTORY_MAX_LENGTH && "text-destructive",
					)}
				>
					{formatNumber(length)} / {formatNumber(BACKSTORY_MAX_LENGTH)}{" "}
					caractères
				</p>
				{errors.backstory && (
					<p id="backstory-error" className="text-destructive">
						{errors.backstory}
					</p>
				)}
			</div>
			{actions}
		</form>
	);
}

/** The errors of the fields that just changed no longer hold. */
function blank(changes: object) {
	return Object.fromEntries(
		Object.keys(changes).map((field) => [field, undefined]),
	);
}
