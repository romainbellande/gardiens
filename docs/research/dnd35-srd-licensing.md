# D&D 3.5 SRD licensing and French translation

Research for [#4](https://github.com/romainbellande/gardiens/issues/4) (child of the wayfinder map [#3](https://github.com/romainbellande/gardiens/issues/3)).
Researched 2026-12-13. **This is not legal advice.** It summarises primary texts so the team can decide. A lawyer should review it before any commercial launch.

## Question

What may *Gardiens* use from D&D 3.5, and what does it owe in return? This covers:

- the scope of the 3.5 SRD under OGL 1.0a (Open Game Content vs Product Identity);
- the obligations of a hosted web game whose AI GM generates text from the SRD;
- the status of OGL 1.0a after Wizards of the Coast's 2023 changes;
- whether an openly licensed French translation of the 3.5 SRD exists.

## Answer in brief

1. **The 3.5 SRD is still usable, and only under OGL 1.0a.** WotC dropped its 2023 plan to "deauthorize" OGL 1.0a and left it "in place, as is. Untouched." Only **SRD 5.1** (and later SRD 5.2/5.2.1) went to CC-BY-4.0. The 3.5 SRD was **never** re-released under Creative Commons.
2. **Scope:** everything in the 3.5 SRD is Open Game Content **except** a short Product Identity list: trademarks, Forgotten Realms/Faerûn, proper names, places, the named planes, Sigil and the Lady of Pain, and 10 named monsters (beholder, mind flayer/illithid, displacer beast, githyanki, githzerai, yuan-ti, umber hulk, carrion crawler, gauth, tanar'ri, baatezu). Content found only in non-SRD books (PHB flavour text, Monster Manual art, settings, splatbooks) is not covered at all.
3. **Obligations:** ship the full OGL 1.0a text with the content. Keep a Section 15 copyright notice that copies the SRD's notice exactly. Mark which parts are Open Game Content. Do not use Product Identity. Do not claim compatibility with "Dungeons & Dragons"/"D&D"/"d20 System".
4. **French:** a French translation of the 3.5 SRD (the "DRS", *Document de Référence du Système*) exists and declares itself OGL 1.0a content. Its translator and publisher are not named in the copy we found, so its provenance is **uncertain**. WotC's official French SRD is **5.1 / 5.2.1 (CC-BY-4.0)**. That text uses 5e vocabulary, not 3.5.

## 1. Status of OGL 1.0a and the 3.5 SRD after 2023

| Date | Source | Statement |
|---|---|---|
| 2003 | 3.5 SRD `Legal` file | "Permission to copy, modify and distribute the files collectively known as the System Reference Document … is granted solely through the use of the Open Gaming License, Version 1.0a." Copyright line: "System Reference Document Copyright 2000-2003, Wizards of the Coast, Inc." |
| 2023-01-19 | D&D Beyond, *Starting the OGL 'Playtest'* (Kyle Brink) [^playtest] | The OGL 1.2 draft proposed "Deauthorizing OGL 1.0a." It also said "Nothing will impact any content you have already published under OGL 1.0a." This plan was superseded eight days later. |
| 2023-01-27 | D&D Beyond, *OGL 1.0a & Creative Commons* (Kyle Brink) [^cc] | "We are leaving OGL 1.0a in place, as is. Untouched." and "We are also making the entire SRD 5.1 available under a Creative Commons license." Neither the 3.5 SRD nor any 3e/d20 SRD is mentioned. |
| current (page updated 2026-03-02) | D&D Beyond, *Systems Reference Document (SRD)* [^srdpage] | Offers SRD 5.1 (OGL and CC versions), SRD 5.2.0 and 5.2.1 (CC only), and localized FR/DE/ES/IT editions. "All future SRDs will use Creative Commons exclusively." No 3.5 / d20 SRD is offered or mentioned. |

**Conclusion:** OGL 1.0a remains the operative license for the 3.5 SRD. Section 9 of the OGL lets licensees "use any authorized version of this License". The 2023 plan would have removed 1.0a from the authorized versions, but it was abandoned, and no later primary statement we found revives it.

**Uncertainty:** WotC did not make the "irrevocable" guarantee for OGL 1.0a. That guarantee covers the CC-BY releases ("We don't control that license and cannot alter or revoke it"). OGL 1.0a itself has no "irrevocable" clause; Section 4 grants a "perpetual" license. A future WotC attempt to deauthorize 1.0a cannot be ruled out from the texts alone. That risk is legal, not technical, and is outside this note's scope.

## 2. What is Open Game Content vs Product Identity

The 3.5 SRD's `Legal` file is primary source [^legal]. It designates Product Identity (OGL §1(e), subject to §7) as follows:

> Dungeons & Dragons, D&D, Player's Handbook, Dungeon Master, Monster Manual, d20 System, Wizards of the Coast, d20 (when used as a trademark), Forgotten Realms, Faerûn, proper names (including those used in the names of spells or items), places, Red Wizard of Thay, the City of Union, Heroic Domains of Ysgard, Ever-Changing Chaos of Limbo, Windswept Depths of Pandemonium, Infinite Layers of the Abyss, Tarterian Depths of Carceri, Gray Waste of Hades, Bleak Eternity of Gehenna, Nine Hells of Baator, Infernal Battlefield of Acheron, Clockwork Nirvana of Mechanus, Peaceable Kingdoms of Arcadia, Seven Mounting Heavens of Celestia, Twin Paradises of Bytopia, Blessed Fields of Elysium, Wilderness of the Beastlands, Olympian Glades of Arborea, Concordant Domain of the Outlands, Sigil, Lady of Pain, Book of Exalted Deeds, Book of Vile Darkness, beholder, gauth, carrion crawler, tanar'ri, baatezu, displacer beast, githyanki, githzerai, mind flayer, illithid, umber hulk, yuan-ti.
>
> All of the rest of the SRD is Open Game Content as described in Section 1(d) of the License.

What this means for Gardiens:

- **Usable (OGC):** core mechanics (abilities, races, classes, skills, feats, combat, conditions), equipment, spells, magic items, monsters (except the listed ones), prestige classes, epic, psionics and divine rules, traps, environment, and generic planar rules. The SRD already renames spells that carried proper names (for example *interposing hand* instead of *Bigby's*). Use those SRD names.
- **Not usable (PI):** the named monsters above, Forgotten Realms/Faerûn and other settings, the Great Wheel plane names as listed, Sigil, and any proper name or place.
- **Never covered:** anything that is not in the SRD. That includes Player's Handbook / DMG / Monster Manual prose and art, Greyhawk/Eberron/Ravenloft, splatbook feats and classes, and named NPCs. The OGL grants nothing for these.

**AI-specific risk:** an LLM has read the full non-SRD books and fan wikis. Unprompted, the GM can name a beholder, a Waterdeep tavern, or a splatbook feat. The SRD license does not cover such output. Mitigations to consider in the GM design: ground the GM in SRD text through retrieval, tell it in the system prompt to use only SRD content and avoid the PI list, and optionally run a deny-list check on output.

## 3. Obligations for a hosted web game

All quotes are from OGL 1.0a [^legal]. "Distribute" (§1(c)) explicitly includes "publicly display, transmit". The SRD content that Gardiens serves to players, whether static rules text or GM narration that reproduces it, should therefore be treated as distributed.

| OGL clause | Text (abridged) | What Gardiens should do |
|---|---|---|
| §2 The License | "You must affix such a notice to any Open Game Content that you Use… No other terms or conditions may be applied to any Open Game Content distributed using this License." | Add an OGL notice to SRD-derived content. Don't put SRD-derived files under another license (MIT, CC, ToS restrictions). Keep them in a clearly separated location (e.g. a `rules/` or `srd/` data directory with its own `LICENSE-OGL`). Game code outside that location can carry any license. |
| §1(d), §1(g) | OGC "means any work covered by this License, including translations and derivative works". "Use" includes "modify, translate and otherwise create Derivative Material". | Rules data, prompts and translations that Gardiens derives from SRD text are themselves OGC and must be offered under the OGL. |
| §6 Copyright notice | "update the COPYRIGHT NOTICE portion of this License to include the exact text of the COPYRIGHT NOTICE of any Open Game Content You are copying". | Section 15 must contain the OGL line plus the SRD's exact notice (below). If a translation is used, add its notice too. If Gardiens contributes original OGC, add a Gardiens line. |
| §7 Product Identity | "agree not to Use any Product Identity, including as an indication as to compatibility… not to indicate compatibility or co-adaptability with any Trademark". | Don't market Gardiens as "D&D 3.5" or "Dungeons & Dragons compatible". Generic phrasing such as "based on the 3.5 System Reference Document / d20 SRD rules under the OGL" is the community norm. Whether citing the SRD title counts as a compatibility claim is **uncertain**; keep wording minimal. |
| §8 Identification | "clearly indicate which portions of the work that you are distributing are Open Game Content." | The legal page should state which content is OGC (e.g. "all game rules, spells, monsters and items text derived from the SRD") and which is Gardiens' own Product Identity (name, logo, setting, characters). |
| §10 Copy of this License | "You MUST include a copy of this License with every copy of the Open Game Content You Distribute." | Host the full OGL 1.0a text, for example at `/legal/ogl`, and link it from every screen that shows rules content, plus the game footer. Also include it in the repo next to the SRD data. |
| §11 Contributor credits | "may not market or advertise the Open Game Content using the name of any Contributor" | Don't advertise with "by Monte Cook / Jonathan Tweet" etc. The names appear only inside Section 15. |
| §13 Termination | Terminates automatically on uncured breach "within 30 days of becoming aware". | Treat compliance issues as P1 fixes. |

The Section 15 notice to reproduce verbatim, from the 3.5 SRD `Legal` file [^legal]:

```
15. COPYRIGHT NOTICE
Open Game License v 1.0a Copyright 2000, Wizards of the Coast, Inc.
System Reference Document Copyright 2000-2003, Wizards of the Coast, Inc.; Authors Jonathan Tweet, Monte Cook, Skip Williams, Rich Baker, Andy Collins, David Noonan, Rich Redman, Bruce R. Cordell, John D. Rateliff, Thomas Reid, James Wyatt, based on original material by E. Gary Gygax and Dave Arneson.
```

**Uncertainty: AI-generated text.** The OGL predates LLMs. It does not say whether paraphrased, freshly generated narration ("the goblin swings and misses") reproduces OGC. Game mechanics as such are generally treated as non-copyrightable; we have not verified that against primary law here. Short narration is likely low-risk. The safe course is still to treat the whole game as distributing OGC and to comply as above. Compliance costs little: one legal page, one notice, and no PI.

## 4. French translation of the 3.5 SRD

**Found:** a complete French "DRS" (*Document de Référence du Système*, 3.5). It is mirrored in the GitHub repository [`orey/DD-3e`](https://github.com/orey/DD-3e) (formerly `orey/srd-3.5`; last README update 15 July 2023) [^orey]. The repo holds `fr/rtf-source/DRS 00 (légal).rtf` … `DRS 40 (monstres T-Z).rtf`, a consolidated 1,134-page PDF `fr/D&D-SRD-3-5-FR.pdf`, and an EN→FR 3.5/5e glossary `GlossaireDD3-DD5.pdf`.

The legal file, `DRS 00 (légal)`, declares itself OGL content:

> La permission de copier, modifier et distribuer les fichiers désignés collectivement sous le nom de Document de Référence du Système (« DRS ») … n'est accordée qu'à travers l'utilisation de la licence ludique libre [Open Game License] v1.0a. … Tout le reste du DRS est du contenu ludique libre selon la description de la Section 1(d) de la licence.

It carries the same Product Identity list, adding "(et leurs traductions)", and the full English OGL 1.0a text.

Caveats:

- **Provenance unknown.** Its Section 15 copies the WotC SRD notice but names **no translator or publisher**. The notice also omits Rateliff, Reid and Wyatt from the author list, and "Player's Handbook" and "the City of Union" from the PI list. Secondary sources suggest it came from Spellbooks/Asmodée, the French 3.5 licensees, around 2004. We could not confirm this from a primary source. **Uncertain.**
- **Coverage gap.** The table of contents covers core rules, epic levels and monsters. It does **not** cover psionics or divine ranks, which the English SRD includes.
- **The repo is not a clean source.** It has no LICENSE file and mixes in non-OGL WotC material (Faerûn and Greyhawk PDFs, conversion guides, character sheets). Only the `DRS` files are OGL-declared.
- **OGL obligations follow the translation.** A translation is OGC under §1(d). Using the DRS text verbatim means copying its notice (§6). If the translator's copyright line is missing, Gardiens cannot fully satisfy "exact text" from a source it can't identify. That is a reason not to ship the DRS text verbatim.

**Alternative official French source:** WotC publishes **SRD 5.1 FR** (`https://media.wizards.com/2023/downloads/dnd/SRD_CC_v5.1_FR.pdf`) and SRD 5.2.1 FR under CC-BY-4.0 [^srdpage]. Its license is clean, but it uses **5e** French terminology, which diverges from 3.5 VF in places (e.g. 3.5 skills such as *Détection* and *Perception auditive* have no 5e equivalent).

## Recommendation

1. **Use the English 3.5 SRD under OGL 1.0a** as Gardiens' rules corpus: mechanics, spells, monsters and items. Store SRD-derived data separately with `LICENSE-OGL` and the Section 15 notice above.
2. **Add an in-game legal page** with the full OGL 1.0a text, the Section 15 notice, an OGC/PI statement (§8), and a declaration of Gardiens' own Product Identity (name, logo, setting, characters). Link it from the footer and the rules screens.
3. **Avoid PI and trademarks.** Don't call the game "D&D" or "D&D compatible". Constrain the AI GM to SRD content and an original setting, with the PI list as a deny-list.
4. **French vocabulary:** use the DRS 3.5 and the `GlossaireDD3-DD5` glossary as a **reference for terms** (single terms are generally not protectable expression), and have Gardiens produce its own French rules text. If DRS text is shipped verbatim, treat it as OGC and keep its OGL notice, knowing the translator line is missing. Its provenance should be confirmed first. WotC's SRD 5.1 FR (CC-BY-4.0) is the clean fallback for shared terms.
5. **Re-check before launch.** If WotC changes OGL 1.0a policy again, or releases older SRDs under CC, this analysis changes. Get a lawyer's review for commercial hosting.

## Open questions / not verified

- Who produced the French DRS, and under what exact notice. A primary source is needed.
- Whether LLM narration derived from the SRD counts as "Distribute"/"Use" of OGC. No authority found.
- The d20 System Trademark License, a separate license that once allowed "d20" logos, is not relevant here and was not researched. Don't use the d20 logo.

## Sources

[^legal]: 3.5 SRD `Legal` file (Wizards of the Coast, 2003), original RTF mirrored at <https://github.com/orey/DD-3e/blob/HEAD/en/rtf-source/00_Legal.rtf>. Contains the Product Identity designation and the full OGL 1.0a text with Section 15.
[^playtest]: Kyle Brink, "Starting the OGL 'Playtest'", D&D Beyond, 2023-01-19, <https://www.dndbeyond.com/posts/1432-starting-the-ogl-playtest>.
[^cc]: Kyle Brink, "OGL 1.0a & Creative Commons", D&D Beyond, 2023-01-27, <https://www.dndbeyond.com/posts/1439-ogl-1-0a-creative-commons>.
[^srdpage]: "Systems Reference Document (SRD)", D&D Beyond (redirected from dnd.wizards.com), last updated 2026-03-02, <https://www.dndbeyond.com/resources/1781-systems-reference-document-srd>.
[^orey]: French DRS 3.5 mirror, <https://github.com/orey/DD-3e>; legal file `fr/rtf-source/DRS 00 (légal).rtf` and `fr/pdfs/DRS 00 (légal).pdf`.
