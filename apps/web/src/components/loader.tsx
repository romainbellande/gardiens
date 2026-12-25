import { Loader2 } from "lucide-react";

export default function Loader() {
	return (
		<div role="status" className="flex justify-center pt-8">
			<Loader2 aria-hidden className="animate-spin motion-reduce:hidden" />
			<span className="sr-only motion-reduce:not-sr-only">Chargement…</span>
		</div>
	);
}
