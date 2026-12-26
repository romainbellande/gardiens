# Writing a Lore

A Lore is one world Players can choose. Each Lore is one Markdown file in `apps/server/lores`. Adding a file there adds a Lore, with no code change. Restart the server to load it: a running server, `bun run dev` included, does not notice changes in this folder.

- The file name is the Lore's slug, which appears in addresses and will be stored with Characters and Adventures. Use lower-case letters, digits and hyphens, and do not rename a Lore that Players have used.
- The text is in French, because Players and the story model read it.
- Players only ever receive the title, the pitch and the races. The body, with its secrets, stays on the server, and so does the list of enemies: a Player reads the name and description of an enemy when they meet it, and not before.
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
enemies: # at least two; names are unique within a Lore
  - name: Naufrageur # up to 60 characters
    description: Il achève ceux que la mer a épargnés. # up to 300 characters
    creature: srd-2024_bandit
  - name: Noyé de la grève
    description: Il cherche encore son navire.
    creature: srd-2024_zombie
---
```

`species` gives the race its rules. It is one of `srd-2024_dragonborn`, `srd-2024_dwarf`, `srd-2024_elf`, `srd-2024_gnome`, `srd-2024_goliath`, `srd-2024_halfling`, `srd-2024_human`, `srd-2024_orc` or `srd-2024_tiefling`.

`enemies` are those the hero may have to fight, one at a time. Choose some for the different places and factions of the Lore, and write each description as the hero sees the enemy, without a secret of the body. The story model picks one for each fight, by its name, and a Chapter keeps its own copy: a change here only shows in the Chapters written after it.

`creature` gives the enemy its numbers, and nothing else: your enemy can look like anything. It is one of these:

| Creature | Armour class | Hit points | Attack | Damage |
| --- | --- | --- | --- | --- |
| `srd-2024_giant-rat` | 13 | 7 | +5 | 1d4 + 3 |
| `srd-2024_mastiff` | 12 | 5 | +3 | 1d6 + 1 |
| `srd-2024_cultist` | 12 | 9 | +3 | 1d4 + 1 |
| `srd-2024_bandit` | 12 | 11 | +3 | 1d6 + 1 |
| `srd-2024_guard` | 16 | 11 | +3 | 1d6 + 1 |
| `srd-2024_goblin-minion` | 12 | 7 | +4 | 1d4 + 2 |
| `srd-2024_goblin-warrior` | 15 | 10 | +4 | 1d6 + 2 |
| `srd-2024_wolf` | 12 | 11 | +4 | 1d6 + 2 |
| `srd-2024_zombie` | 8 | 15 | +3 | 1d8 + 1 |

A hero of level 1 can face any of them alone. The cultist is the easiest to beat, and the goblin warrior the hardest. The table that counts is in `packages/api/src/srd-gear.ts`.

No other field is accepted.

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

The objects under `Récompenses` and `Objets clés` can become the Items that a hero finds and carries, so make them small enough. A weapon or an armour takes its numbers from the SRD, whatever the text says of it.

`**But :**` and `**Secret :**` start a line, with their text on the same line. Clues must be spread over at least two locations.

The checks cover the structure, not the story. Start from the main conflict, then make sure that every faction, item, clue and rule can change at least one choice, and cut what cannot.

[Les Noyés de Combe-Vive](../apps/server/lores/les-noyes-de-combe-vive.md) is a complete example. The checks are in `packages/api/src/lore-body.ts` and `packages/api/src/lores.ts`.
