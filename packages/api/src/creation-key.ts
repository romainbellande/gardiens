import { z } from "zod";

/**
 * 128 random bits that a client makes for one thing it wants created. Asking
 * again with the same key, after a lost answer, gives the thing already created.
 */
export const creationKeySchema = z.hex().length(32);

export function newCreationKey() {
	// Not `crypto.randomUUID`, which browsers only offer over HTTPS.
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}
