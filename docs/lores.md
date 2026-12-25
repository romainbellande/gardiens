# Writing a Lore

A Lore is one world Players can choose. Each Lore is one Markdown file in `apps/server/lores`. Adding a file there adds a Lore, with no code change. Restart the server to load it: a running server, `bun run dev` included, does not notice changes in this folder.

- The file name is the Lore's slug, which appears in addresses and will be stored with Characters and Adventures. Use lower-case letters, digits and hyphens, and do not rename a Lore that Players have used.
- The text is in French, because Players and the story model read it.
- Players only ever receive the frontmatter. The body, with its secrets, stays on the server.
- Names and places must be original, or come from the SRD 5.2.1.

The server checks every Lore when it starts. If one is invalid, it does not start, and lists each file with everything wrong in it. `bun run test` runs the same checks on the Lores in this folder.

## Frontmatter

```yaml
---
title: Le Phare éteint # up to 80 characters
pitch: >- # up to 400 characters, shown to Players, so no spoilers
  Un phare s’est éteint, et les navires ne rentrent plus.
races: # at least one; names are unique within a Lore
  - name: Gens du port # up to 60 characters
    description: Vous connaissez chaque marée. # up to 300 characters
    species: srd-2024_human
---
```

`species` gives the race its rules. It is one of `srd-2024_dragonborn`, `srd-2024_dwarf`, `srd-2024_elf`, `srd-2024_gnome`, `srd-2024_goliath`, `srd-2024_halfling`, `srd-2024_human`, `srd-2024_orc` or `srd-2024_tiefling`. No other field is accepted.

## Body

The headings below are required, at these levels and with these exact words. `…` is a name you choose. The order is free, and any other heading is refused, so that a typo cannot go unnoticed. Every section needs text, except those marked "group".

```markdown
Free text before the first heading: tone, timing, ways into the story.

## Conflit principal                (group)
### Antagoniste : …                 who, and why
### Enjeux                          what happens if the hero fails
## Région : …                       (group)
### Lieu : …                        4 to 6 locations, each with its purpose
#### PNJ : …                        1 or 2 per location
**But :** what they want
**Secret :** what they hide
#### Dangers
#### Récompenses
## Factions                         (group)
### Faction : …                     exactly 2, with opposing goals
**But :** what they want
## Règle spéciale : …               one form of magic or technology
### Limite                          its limit or cost
## Objets clés                      (group)
### Objet : …                       3 to 5
## Passé                            the past event behind the conflict
### Indice : …                      2 or more clues; the name is that of a Lieu
## Mystère                          the hidden truth
```

`**But :**` and `**Secret :**` start a line, with their text on the same line. Clues must be spread over at least two locations.

The checks cover the structure, not the story. Start from the main conflict, then make sure that every faction, item, clue and rule can change at least one choice, and cut what cannot.

[Les Noyés de Combe-Vive](../apps/server/lores/les-noyes-de-combe-vive.md) is a complete example. The checks are in `packages/api/src/lore-body.ts` and `packages/api/src/lores.ts`.
