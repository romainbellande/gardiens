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

/** Another holder has the Entry's edit lock ("X is editing"); `holder` may name several. */
export class LoreLockedError extends Error {
	readonly holder: string;
	constructor(holder: string) {
		super(`${holder} is editing`);
		this.name = "LoreLockedError";
		this.holder = holder;
	}
}

/** The caller no longer holds the lock (lease lapsed or taken over). */
export class LoreLockLostError extends Error {
	constructor(path: string) {
		super(`The edit lock on ${path} was lost`);
		this.name = "LoreLockLostError";
	}
}
