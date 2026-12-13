export type FieldError = { field: string; message: string };
export type LoreWarning = { field: string; message: string };

/** Rejected save: every problem is tied to a field (`path` for the Entry path itself). */
export class LoreValidationError extends Error {
	readonly errors: FieldError[];
	constructor(errors: FieldError[]) {
		super(errors.map((e) => `${e.field}: ${e.message}`).join("; "));
		this.name = "LoreValidationError";
		this.errors = errors;
	}
}

export class LoreNotFoundError extends Error {
	constructor(what: string) {
		super(`${what} not found`);
		this.name = "LoreNotFoundError";
	}
}
