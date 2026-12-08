# data/random-battles/: generadores de equipos aleatorios

- Un generador por gen: `genN/teams.ts` + `genN/sets.json` (gen 1 usa `data.json`). Herencia: gen1 → gen2 → … → gen8 → `gen9/teams.ts` (`RandomTeams`).
- Entrada: `getTeam()` (`gen9/teams.ts:260`) llama a `this[format.team + 'Team']`, por ejemplo `randomTeam()` (`:1759`). `randomSet()` está en `:1505` y `getPokemonPool()` en `:1648`. El pool es `Object.keys(this.randomSets)` (509 especies en gen 9), sin filtrar por tier.
- El generador lo elige `Teams.getGenerator` (`sim/teams.ts:628`) según `format.mod` o, en casos especiales, el id del formato.
- Precedente de filtro por generación: «9 for 9» (`gen9/teams.ts:1773`, `species.gen`).
- Trucos en los sets:
  - Mega: claves `*mega*` y `species.requiredItems`, 1 por equipo (gen 7).
  - Z: rol «Z-Move user» (`gen7/teams.ts:669`).
  - Dynamax y Gigamax: rol «Dynamax User» y claves `*gmax` (`gen8/teams.ts:792`).
  - Tera: `teraTypes` del set (gen 9).
- Los formatos random rechazan reglas `-`, `+` y `*` (`hasDirectCustomBanlistChanges`, `gen9/teams.ts:333`). Las reglas con valor sí se admiten.
- **No editar los `sets.json`.** Los mantiene el Showdown original y pesan mucho.

## Royale
`royale/teams.ts` (`RandomRoyaleTeams`, extiende `RandomTeams` de gen 9):
- Un generador por era (gen 5–9), creado bajo demanda y con el PRNG compartido. Cada hueco: elige la era (`Royale Era Weights`), luego la especie, y llama al `randomSet` de esa era. Un único `teamDetails` por equipo.
- Los mínimos (`Royale Min *`) se rellenan primero. El constructor lanza un error si un mínimo es imposible.
- `usedSpecies` en la instancia implementa `Royale Unique Species`.
- Convierte nombres a la dex royale y añade `royaleEra` a cada set. `royaleStats` cuenta descartes (0 hasta ahora).
- Registrado en `sim/teams.ts:getGenerator`. Tests: `test/random-battles/royale.js`.
- Pendiente: los niveles son los de cada era, sin equilibrar entre eras (simulador de balance, fase 1.6).
