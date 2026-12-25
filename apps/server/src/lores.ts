import { fileURLToPath } from "node:url";
import { loadLores } from "@gardiens/api/lores";

/**
 * The worlds players can choose, checked once when the server starts.
 *
 * `../lores` is apps/server/lores both from `src` and from the build in `dist`.
 */
export const lores = loadLores(
	fileURLToPath(new URL("../lores", import.meta.url)),
);
