import { type CharacterProfile, PRONOUNS } from "@gardiens/rules";
import { Checkbox } from "@gardiens/ui/components/checkbox";
import { Input } from "@gardiens/ui/components/input";
import { Label } from "@gardiens/ui/components/label";
import { Textarea } from "@gardiens/ui/components/textarea";

type Props = {
	profile: CharacterProfile;
	onChange: (profile: CharacterProfile) => void;
	disabled?: boolean;
	/** Gamebook mode shows only the identity fields. */
	only?: "identity" | "backstory";
};

const TEXTS = [
	["appearance", "Apparence"],
	["personality", "Personnalité"],
	["origins", "Origines"],
	["motive", "Ce qui vous pousse à partir"],
] as const;

export function ProfileFields({ profile, onChange, disabled, only }: Props) {
	const set = (patch: Partial<CharacterProfile>) =>
		onChange({ ...profile, ...patch });
	return (
		<div className="space-y-4">
			{only !== "backstory" && (
				<>
					<div className="space-y-2">
						<Label htmlFor="name">Nom</Label>
						<Input
							id="name"
							value={profile.name}
							maxLength={60}
							disabled={disabled}
							onChange={(e) => set({ name: e.target.value })}
						/>
					</div>
					<fieldset className="space-y-2" disabled={disabled}>
						<legend className="text-xs font-medium">
							Accord grammatical (le MJ en a besoin pour la narration)
						</legend>
						<div className="flex gap-4">
							{PRONOUNS.map((p) => (
								<Label key={p} className="gap-2">
									<input
										type="radio"
										name="pronoun"
										checked={profile.pronoun === p}
										onChange={() => set({ pronoun: p })}
									/>
									{p}
								</Label>
							))}
						</div>
					</fieldset>
				</>
			)}
			{only !== "identity" && (
				<>
					{TEXTS.map(([key, label]) => (
						<div key={key} className="space-y-2">
							<Label htmlFor={key}>{label}</Label>
							<Textarea
								id={key}
								value={profile[key]}
								maxLength={600}
								disabled={disabled}
								onChange={(e) => set({ [key]: e.target.value })}
							/>
						</div>
					))}
					<div className="space-y-2">
						<Label htmlFor="secret">Secret (lu par le MJ uniquement)</Label>
						<Textarea
							id="secret"
							value={profile.secret ?? ""}
							maxLength={1000}
							disabled={disabled}
							onChange={(e) => set({ secret: e.target.value || null })}
						/>
					</div>
					<Label className="gap-2">
						<Checkbox
							checked={profile.gmMayAddTies}
							disabled={disabled}
							onCheckedChange={(v) => set({ gmMayAddTies: v === true })}
						/>
						Le MJ peut ajouter des liens avec le Lore, des PNJ et des accroches
					</Label>
				</>
			)}
		</div>
	);
}
