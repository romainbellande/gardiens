/**
 * A gamebook Choice: a numbered entry on parchment. Selection shows an
 * oxblood bar and a filled numeral, so it never relies on colour alone.
 */
export function Choice(props: {
	number: number;
	title: string;
	text: string;
	detail: string;
	selected: boolean;
	onPick: () => void;
}) {
	return (
		<button
			type="button"
			className="choice"
			aria-pressed={props.selected}
			onClick={props.onPick}
		>
			{props.selected && (
				<span
					aria-hidden="true"
					className="choice-marker"
					data-slot="choice-marker"
				/>
			)}
			<span aria-hidden="true" className="choice-num">
				{props.number}
			</span>
			<span>
				<span className="choice-text">{props.text}</span>
				<span className="choice-detail">
					{props.title} : {props.detail}
				</span>
			</span>
		</button>
	);
}

/** « Page N sur M » with one diamond pip per page, filled up to the current one. */
export function PageProgress({
	current,
	total,
}: {
	current: number;
	total: number;
}) {
	return (
		<div className="flex items-center justify-between gap-3">
			<p className="eyebrow">
				Page {current} sur {total}
			</p>
			<span aria-hidden="true" className="pips">
				{Array.from({ length: total }, (_, i) => (
					<i key={i} data-on={i < current ? "" : undefined} />
				))}
			</span>
		</div>
	);
}
