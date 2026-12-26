import { useState } from "react";

import { type Option, OptionList } from "@/components/option-list";

/** One option to pick, then a button to go on with it. */
export function OptionForm({
	name,
	labelledBy,
	options,
	initial,
	missing,
	onPick,
	onDone,
	isLocked,
	actions,
}: {
	name: string;
	labelledBy: string;
	options: Option<string>[];
	initial?: string;
	/** What to say to a Player who picked nothing. */
	missing: string;
	onPick?: (value: string) => void;
	onDone: (value: string) => void;
	/** Keeps the pick as it is, while something is made of it. */
	isLocked?: boolean;
	/** The submit button and what goes with it. */
	actions: React.ReactNode;
}) {
	const [value, setValue] = useState(initial);
	const [error, setError] = useState<string>();
	// An option that goes away takes its pick with it, even if it comes back.
	if (value && !options.some((option) => option.value === value))
		setValue(undefined);

	return (
		<form
			noValidate
			className="flex flex-col gap-8"
			onSubmit={(event) => {
				event.preventDefault();
				if (isLocked) return;
				if (value) {
					onDone(value);
					return;
				}
				setError(missing);
				event.currentTarget
					.querySelector<HTMLInputElement>("input[type=radio]")
					?.focus();
			}}
		>
			<OptionList
				name={name}
				labelledBy={labelledBy}
				options={options}
				value={value}
				error={error}
				onChange={(picked) => {
					if (isLocked) return;
					setValue(picked);
					setError(undefined);
					onPick?.(picked);
				}}
			/>
			{actions}
		</form>
	);
}
