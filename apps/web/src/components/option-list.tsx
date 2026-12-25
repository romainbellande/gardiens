import { cn } from "@gardiens/ui/lib/utils";
import { useId } from "react";

export type Option<Value extends string> = {
	value: Value;
	label: string;
	/** Without one, the label is a sentence of the story and reads like it. */
	description?: string;
	/** What to know before picking such a sentence. */
	note?: React.ReactNode;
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
			{options.map((option) => (
				<OptionCard
					key={option.value}
					type="radio"
					name={name}
					option={option}
					checked={option.value === value}
					onChange={() => onChange(option.value)}
				/>
			))}
		</div>
	);
}

/** One radio button or checkbox, with its explanation. */
export function OptionCard({
	type,
	name,
	option: { value, label, description, note },
	checked,
	disabled,
	onChange,
}: {
	type: "radio" | "checkbox";
	name: string;
	option: Option<string>;
	checked: boolean;
	disabled?: boolean;
	onChange: () => void;
}) {
	const id = useId();

	return (
		<label className="has-checked:border-primary has-checked:bg-card has-focus-visible:ring-ring has-focus-visible:ring-offset-background border-input has-checked:ring-primary has-disabled:border-border flex cursor-pointer gap-3 border p-4 has-checked:ring-1 has-focus-visible:ring-2 has-focus-visible:ring-offset-2 has-disabled:cursor-not-allowed">
			<input
				type={type}
				name={name}
				value={value}
				checked={checked}
				disabled={disabled}
				onChange={onChange}
				aria-labelledby={id}
				aria-describedby={
					(description ?? note) ? `${id}-description` : undefined
				}
				className="accent-primary mt-1 size-5 shrink-0 outline-none"
			/>
			<span className="flex min-w-0 flex-col gap-1 wrap-anywhere">
				<span
					id={id}
					className={cn(
						description
							? "font-heading text-lg font-medium"
							: "font-serif text-lg/relaxed",
						disabled && "text-muted-foreground",
					)}
				>
					{label}
				</span>
				{(description ?? note) && (
					<span
						id={`${id}-description`}
						className="text-muted-foreground text-base/relaxed"
					>
						{description ?? note}
					</span>
				)}
			</span>
		</label>
	);
}
