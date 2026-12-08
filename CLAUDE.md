# pokemon-showdown-J

Fork personal del servidor de Pokémon Showdown (TypeScript, Node) para crear **Random Royale**: un random battle todos contra todos para hasta 8 jugadores. Tiene selector de generaciones y permite Mega, Z, Dynamax y Tera en la misma partida. El usuario habla español. El cliente (la interfaz de batalla) **no está en este repo**: es un fork de `smogon/pokemon-showdown-client` en `~/Projects/pokemon-showdown-clien-Jt`. Se trabaja solo en el cliente nuevo (Preact, `play.pokemonshowdown.com/src/`).

## Para continuar un trabajo
Lee solo la sección **«▶ Para continuar»** de `docs/royale/PENDING.md`. El diseño y las decisiones están en `docs/royale/PLAN.md` (léelo por secciones con `grep -n "^## "`).

## Comandos
- Instalar y compilar: `npm install` (hecho), `node build` (genera `dist/`). Si un archivo se renombra o se borra, borra también su `.js` viejo en `dist/`: `node build` no lo limpia y puede pisar datos (pasó con las reglas Royale).
- Servidor: `node pokemon-showdown start`; se juega en `http://localhost:8000` con el cliente oficial.
- Tipos: `npm run tsc`. Lint: `npx oxlint [ruta]`.
- Tests de un archivo: `npx mocha --no-config --ui bdd --reporter dot --exit test/main.js <archivo>`. Suite rápida completa: `npx mocha` (≈12 s). `npm test` añade el lint.
- Tests Royale: `test/sim/misc/royale-engine.js`, `test/sim/misc/royale-rules.js`, `test/random-battles/royale.js`, `test/server/royale.js`.
- Batallas de prueba: `node pokemon-showdown simulate-battle` y `sim/tools/runner.ts` (IA aleatoria).

## Mapa
- `sim/`: motor de batalla puro (Battle, Side, Pokemon, acciones, cola, stream). Ver `sim/CLAUDE.md`.
- `data/`: datos y reglas (`rulesets.ts`, `moves.ts`, `items.ts`…) y `mods/` por generación o formato. Ver `data/CLAUDE.md`.
- `data/random-battles/`: generadores de equipos aleatorios por gen. Ver su `CLAUDE.md`.
- `config/formats.ts`: lista de formatos. `config/CUSTOM-RULES.md`: sintaxis de reglas (`formato@@@regla, regla = valor`).
- `server/`: salas, batallas (`room-battle.ts`), retos, plugins de chat con páginas HTML. Ver `server/CLAUDE.md`.
- `test/`: `test/sim/` (motor), `test/random-battles/` y `test/server/`. Guía: `test/TESTS.md`.
- Protocolo cliente-servidor: `PROTOCOL.md` y `sim/SIM-PROTOCOL.md`.

## Reglas del proyecto
- **Código nuestro en archivos nuevos siempre que se pueda:** `data/mods/royale/`, `data/random-battles/royale/`, `server/chat-plugins/royale.ts`, `test/**/royale*.js`. Excepción: las reglas Royale viven en `data/rulesets.ts` (bloque `// Royale: begin/end`). Los archivos del Showdown original se tocan lo mínimo, con un comentario `// Royale:` en cada cambio, para que fusionar el original siga siendo posible.
- No editar los datos generados ni los grandes (`data/learnsets.ts`, `data/pokedex.ts`, `sets.json`) salvo que el plan lo diga.
- Estilo del original: tabuladores, `oxlint`, sin dependencias nuevas.
- Antes de dar algo por terminado: `npm run tsc`, `npx oxlint` sobre lo tocado y los tests del área.
- Trabajo en la rama `royale`. **No hacer commit sin que el usuario lo pida.**
- Ninguna fase empieza sin aprobación del usuario en `docs/royale/PLAN.md`.

## Agentes
- Trabajo grande: subagentes en paralelo, **máximo 4 a la vez** (portátil de 15 GiB), cada uno en su worktree `.claude/worktrees/<nombre>` con `node_modules` enlazado. Usa el modelo barato para lo mecánico.
- Cada subagente recibe los archivos exactos, el resultado esperado y su límite de alcance. Dos agentes nunca tocan el mismo archivo.
- Escribe primero el contrato compartido (nombres de reglas, tipos), después lanza los agentes y al final integra y verifica tú.

## Ahorro de tokens
- No explores a ciegas: usa este mapa, las notas de cada carpeta, `grep` y lecturas por rango. `sim/battle.ts`, `data/moves.ts` y `data/rulesets.ts` son enormes; nunca los leas enteros.
- Tareas pequeñas: hazlas directamente, sin agentes ni planes largos. Respuestas cortas, sin repetir el diff.
- Al cerrar una tarea grande, dile al usuario en una línea: «tarea cerrada: conviene `/clear` (o `/compact`) y `/usage`».
