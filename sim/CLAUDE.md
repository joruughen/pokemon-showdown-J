# sim/: motor de batalla

Motor puro y determinista (PRNG con semilla). No importa nada de `server/`.

## Archivos clave
- `battle.ts`: creación de lados (`:230`), `start()` y emparejamiento `foe` (`:1962`), eventos (`runEvent`, `:1029`), objetivos (`validTargetLoc` `:2432`, `getTarget` `:2469`, `getRandomTarget` `:2542`), Dynamax (`:2793`).
- `side.ts`: ids `p1..p4` (`:236`), `dynamaxUsed` (`:265`), `foes()` (`:379`, ya sirve para N jugadores), parser de elecciones (`:1237`, objetivo `[1-3]` en `:1240`).
- `pokemon.ts`: `isAdjacent` (`:762`), `getAtLoc`/`getLocOf` (`:791`), `getMoveTargets` (`:814`), `getDynamaxRequest` (`:1073`).
- `battle-actions.ts`: `canZMove` (`:1508`), `modifyDamage` (`:1771`, modificador de área FFA = 0,5 en `:1793`), `canMegaEvo` (`:1927`), `canTerastallize` (`:1982`).
- `battle-stream.ts`: streams y canales por jugador (`:393`). `dex-formats.ts`: `playerCount` (`:536`), reglas con valor (`:896`).

## Royale
- **Fase 1 (4 jugadores): no tocar `sim/`.** Cambia el comportamiento desde `data/mods/royale/` (scripts y overrides `pokemon`/`side`/`actions` del formato) y desde las reglas.
- **Fase 2 (hasta 8):** las suposiciones de «4 lados» o «2 mitades» están listadas en `docs/royale/PLAN.md` §6, Fase 2. Usa índice absoluto de jugador para los objetivos, no un desplazamiento relativo.
- Cada cambio en este directorio lleva el comentario `// Royale:` y un test en `test/sim/misc/royale*.js`.
- Tests cercanos: `test/sim/misc/{target-resolution,multi-battle,dynamax,terastal,megaevolution,zmoves}.js`.
