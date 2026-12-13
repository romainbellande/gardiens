import { expect, test } from "bun:test";

import {
	ADAPTATION_NOTE_FR,
	CC_BY_URL,
	LEGAL_INTRO_FR,
	SRD_ATTRIBUTION_EN,
} from "./legal";

test("canonical SRD attribution is verbatim", () => {
	expect(SRD_ATTRIBUTION_EN).toBe(
		'This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd.',
	);
});

test("legal copy never brands the product as D&D", () => {
	for (const text of [LEGAL_INTRO_FR, ADAPTATION_NOTE_FR]) {
		expect(text).not.toMatch(/D&D|Dungeons/i);
	}
	expect(CC_BY_URL).toBe("https://creativecommons.org/licenses/by/4.0/");
});
