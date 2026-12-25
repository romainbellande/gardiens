import { useId } from "react";

export type Option<Value extends string> = {
	value: Value;
	label: string;
	description: string;
};

/** Radio buttons that each explain themselves. */
export function OptionList<Value extends string>({
	name,
	labelledBy,
	options,
	value,
	onChange,
	error,
}: {
	name: string;
	/** Id of the element that asks the question. */
	labelledBy: string;
	options: Option<Value>[];
	value: Value | undefined;
	onChange: (value: Value) => void;
	error?: string;
}) {
	const id = useId();

	return (
		<div
			role="radiogroup"
			aria-labelledby={labelledBy}
			aria-describedby={error ? `${id}-error` : undefined}
			className="flex flex-col gap-3"
		>
			{/* First, because the focus goes to the first option. */}
			{error && (
				<p id={`${id}-error`} role="alert" className="text-destructive">
					{error}
				</p>
			)}
			{options.map((option, index) => (
				<label
					key={option.value}
					className="has-checked:border-primary has-checked:bg-card has-focus-visible:ring-ring has-focus-visible:ring-offset-background border-input has-checked:ring-primary flex cursor-pointer gap-3 border p-4 has-checked:ring-1 has-focus-visible:ring-2 has-focus-visible:ring-offset-2"
				>
					<input
						type="radio"
						name={name}
						value={option.value}
						checked={option.value === value}
						onChange={() => onChange(option.value)}
						aria-labelledby={`${id}-${index}`}
						aria-describedby={`${id}-${index}-description`}
						className="accent-primary mt-1 size-5 shrink-0 outline-none"
					/>
					<span className="flex flex-col gap-1">
						<span
							id={`${id}-${index}`}
							className="font-heading text-lg font-medium"
						>
							{option.label}
						</span>
						<span
							id={`${id}-${index}-description`}
							className="text-muted-foreground text-base/relaxed"
						>
							{option.description}
						</span>
					</span>
				</label>
			))}
		</div>
	);
}
