import { Loader2 } from "lucide-react";

export default function Loader() {
	return (
		<div
			aria-live="polite"
			className="font-display text-gold-hi flex h-full items-center justify-center gap-3 pt-8 text-sm tracking-[0.2em] uppercase"
			role="status"
		>
			<Loader2 aria-hidden="true" className="text-gold animate-spin" />
			Chargement…
		</div>
	);
}
