import type { Turn } from "@/lib/adventures";
import { PastLoot } from "./loot";
import { FoughtFight } from "./round";
import { PastRoll } from "./skill-test-result";
import { StoryText } from "./story-text";

/** The pages already read, in order, with what the Player did on each. */
export function PastTurns({ turns }: { turns: Turn[] }) {
	return (
		<div className="flex flex-col gap-14">
			{turns.map(
				({ number, event, choice, roll, fight, consequence, loot }) => (
					<section key={number} className="flex flex-col gap-6">
						<h2 className="text-2xl font-medium">Passage {number}</h2>
						<StoryText text={event} />
						{choice && <TakenChoice text={choice} />}
						{roll && <PastRoll roll={roll} />}
						{fight && <FoughtFight fight={fight} />}
						<StoryText text={consequence} />
						{loot.length > 0 && <PastLoot loot={loot} />}
					</section>
				),
			)}
		</div>
	);
}

export function TakenChoice({ text }: { text: string }) {
	return (
		<p className="text-muted-foreground max-w-measure text-base/relaxed wrap-anywhere">
			Votre choix : <span className="font-serif italic">{text}</span>
		</p>
	);
}
