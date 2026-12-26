import { ABILITIES, SKILLS } from "@gardiens/api/srd";
import { Button } from "@gardiens/ui/components/button";

import { OptionForm } from "@/components/option-form";
import type { Chapter } from "@/lib/adventures";

/** The Choices of an Event: one to pick, then to confirm. */
export function ChoiceForm({
	choices,
	onConfirm,
	isPending,
	error,
}: {
	choices: Chapter["event"]["choices"];
	/** Gets the id of the Choice. */
	onConfirm: (choice: string) => void;
	isPending: boolean;
	/** Why the last confirmation failed. */
	error?: string;
}) {
	return (
		<div className="flex flex-col gap-5">
			<h3 id="choices" className="text-xl font-medium">
				Que faites-vous ?
			</h3>
			<OptionForm
				name="choice"
				labelledBy="choices"
				options={choices.map(({ id, text, skill, item }) => ({
					value: id,
					label: text,
					note: (skill || item) && (
						<>
							{item && (
								<span className="block">
									Grâce à un objet de votre inventaire :{" "}
									<span className="text-foreground font-medium">{item}</span>
								</span>
							)}
							{skill && (
								<span className="block">
									Risqué : un dé décidera de l’issue. Compétence :{" "}
									<span className="text-foreground font-medium">
										{SKILLS[skill].label}
									</span>{" "}
									({ABILITIES[SKILLS[skill].ability]})
								</span>
							)}
						</>
					),
				}))}
				missing="Décidez de ce que vous faites pour continuer."
				onDone={onConfirm}
				isLocked={isPending}
				actions={
					<div className="flex flex-col items-start gap-5">
						{error && (
							<p role="alert" className="text-destructive max-w-measure">
								{error}
							</p>
						)}
						<Button
							type="submit"
							size="lg"
							disabled={isPending}
							focusableWhenDisabled
						>
							{isPending ? "Confirmation…" : "Confirmer ce choix"}
						</Button>
					</div>
				}
			/>
		</div>
	);
}
