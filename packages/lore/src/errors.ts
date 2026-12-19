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

/**
 * Another holder has the Entry's edit lock ("X is editing"); `holder` may name several.
 * `ownTab`: the holder is the caller in another browser tab ("X (another tab) is editing").
 */
export class LoreLockedError extends Error {
	readonly holder: string;
	readonly ownTab: boolean;
	constructor(holder: string, ownTab = false) {
		super(`${holder}${ownTab ? " (another tab)" : ""} is editing`);
		this.name = "LoreLockedError";
		this.holder = holder;
		this.ownTab = ownTab;
	}
}

/** The caller no longer holds the lock (lease lapsed or taken over). */
export class LoreLockLostError extends Error {
	constructor(path: string) {
		super(`The edit lock on ${path} was lost`);
		this.name = "LoreLockLostError";
	}
}
