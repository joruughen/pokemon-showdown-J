# Random Royale — contrato compartido (v1, 2026-12-08)

Fuente de verdad para los agentes. Si algo del código contradice este contrato, **avisa al líder; no lo cambies tú**. Lo ya hecho está marcado ✅.

## 1. Formato y reglas
- ✅ Formato `[Gen 9] Random Royale` (`gen9randomroyale`) en `config/formats.ts`:
  - `mod: 'royale'`, `team: 'random'`, `gameType: 'freeforall'`.
- ✅ Mod: `data/mods/royale/scripts.ts` (`inherit: 'gen9'`).
- ✅ Reglas **dentro de `data/rulesets.ts`**, en el bloque `// Royale: begin … // Royale: end` (`RoyaleRulesets`, esparcido en `Rulesets`). Tienen que estar en la dex base porque `Dex.formats.validate` valida los códigos `@@@` contra ella, y los archivos de datos no pueden importar nada (test «Dex data should never import»).
- ✅ Mecánicas especiales en `data/mods/royale/scripts.ts` (sin imports).
- ✅ Regla genérica `Player Count = N` (2–8, solo en FFA), en `data/rulesets.ts`.

| Regla (id) | Tipo | Defecto | Quién implementa el comportamiento |
|---|---|---|---|
| `Player Count = N` (`playercount`) | valor 2–8; en Random Royale se cambia con `!!` | 8 (en el ruleset; «Empezar ya» lo fija a los jugadores que haya) | Motor: `Format#playerCount` lo lee |
| `Royale Eras = 5/6/7/8/9` | valor (lista con `/`, normalizada y ordenada) | 5/6/7/8/9 | Generador |
| `Royale Era Weights = equal\|species` | valor | equal | Generador |
| `Royale Gimmicks = mega/z/dynamax/tera` o `none` | valor | las 4 | Generador (qué sets salen) + Mod (qué se permite en batalla) |
| `Royale Min Mega/Z/Dynamax/Tera = N` | valor 0–6; exige el truco activado | (ausente = 0) | Generador |
| `Royale Era Traits` | interruptor | activado | Mod |
| `Royale Unique Species` | interruptor | **desactivado** | Generador |
| `Royale Harass Mod` | interruptor | activado | Mod |
| `Royale Revenge Mod` | interruptor | activado | Mod |
| `Royale Bounty Mod` | interruptor | activado | Mod |
| `Royale Close Range Mod` | interruptor | **desactivado** (el usuario quiere que los ataques de área golpeen a todos; no se ofrece en el panel) | **Motor** (geometría) |
| `Royale Storm = T` | entero, 0 = apagado | 20 | Mod |
| `Royale Trainers` | interruptor, solo visual (`|rule|Royale Trainers: …`) | **desactivado** | **Cliente** (escena más ancha con el entrenador de cada jugador) |

**Sintaxis del código compartible.** Para cambiar un valor que ya está en el formato se usa `!!`; para quitar un interruptor, `!`. Ejemplo:

`gen9randomroyale@@@!!Player Count = 6, !!Royale Eras = 7/8/9, Royale Unique Species, !Royale Bounty Mod, !!Royale Storm = 0, Royale Min Mega = 1`

Los nombres e ids de las reglas **no cambian** sin pasar por el líder.

`Player Count = 8` **está** en el ruleset de Random Royale, así que se cambia con `!!Player Count = N`. El panel no lo usa: la batalla abre 8 puestos y se empieza antes con «Empezar ya».

## 2. Era de cada Pokémon
- El generador pone en cada set `royaleEra: 5|6|7|8|9`.
- El campo llega intacto a `pokemon.set` porque `Battle.getTeam` no empaqueta los equipos generados.
- En batalla se lee con `(pokemon.set as any).royaleEra`. Si falta (equipos puestos a mano en los tests), cuenta como era 9.

| Era | Mecánica que puede traer |
|---|---|
| 5 | ninguna |
| 6 | Mega (set Mega con su piedra) |
| 7 | Mega (piedra) o Z (cristal; set con rol «Z-Move user») |
| 8 | Dynamax (cualquiera salvo `cannotDynamax`); Gigamax si `set.gigantamax` |
| 9 | Tera (`set.teraType`) |

## 3. Mecánicas en batalla (Mod)
- Una mecánica solo se permite si está en `Royale Gimmicks` **y** corresponde a la era del Pokémon (tabla de §2).
- **Un Pokémon, una mecánica, para siempre:**
  - Mega o Z excluye las demás (el motor ya lo hace);
  - hay que **añadir** el bloqueo Tera ↔ Dynamax.
- **Cada mecánica una vez por jugador y batalla**, como en los juegos. Dynamax pasa a funcionar en gen 9 (`dynamaxUsed` empieza en `false` en este mod; referencia: `data/mods/gen9touhoumons/scripts.ts`).
- **Rasgos de era:** un Pokémon de era < 9 usa los tipos y las estadísticas base de `Dex.mod('gen' + era)` si difieren de los de gen 9. En la práctica afecta sobre todo a la era 5: tipos antes de Hada y estadísticas antes de los cambios de gen 6.

## 4. Anti-alianzas (Mod, salvo Close Range)
Los mensajes de batalla van en español, con `this.add('-message', …)`, como mucho uno por efecto, objetivo y turno.

- **Acoso:**
  - en `onModifyDamage(damage, source, target, move)`, `k` = número de lados distintos (que no sean el de `source` ni el de `target`) en `target.attackedBy` con `thisTurn` y daño numérico > 0;
  - multiplicador `[1, 0.75, 0.5, 0.35][min(k, 3)]`.
- **Venganza:** ×1,25 si el lado del objetivo dañó al activo del lado de `source` este turno o el anterior. No se acumula.
- **Remate:** cuando `source` debilita a un Pokémon de otro lado y sigue vivo, cura `floor(maxhp/4)`.
- **Tormenta:**
  - al final de cada turno con `turn >= T`, todos los activos vivos pierden `max(1, floor(maxhp * n/16))`, con `n = min(4, 1 + floor((turn - T)/5))`;
  - mensaje al empezar y cada vez que sube `n`;
  - `T = 0` la apaga.
- **Alcance cercano (Motor):** los ataques de área (`allAdjacent`, `allAdjacentFoes`) solo golpean a los Pokémon cuya columna difiere en ≤ 1 (las dos filas). Los ataques de un objetivo alcanzan a cualquiera.

## 5. Geometría, objetivos y protocolo (Motor ↔ Cliente)
- **Lados:**
  - `p1..pN` (N ≤ 8), con `side.n` de 0 a N-1;
  - **mitad** = `n % 2` (fila), **columna** = `floor(n / 2)` (0–3);
  - mitad 0: p1, p3, p5, p7; mitad 1: p2, p4, p6, p8;
  - en FFA, `activePerHalf = ceil(N / 2)`, y con N = 4 sigue siendo 2.
- **Identificador de Pokémon:** `pXy`, con `y = 'abcd'[columna]`, como hace hoy `getSlot` (p5 → `p5c`, p8 → `p8d`).
- **Objetivo (`move M T`):**
  - `T = +(columna+1)` si el objetivo está en la otra mitad y `T = -(columna+1)` si está en la propia (±1…±4);
  - un objetivo propio con columna propia = uno mismo;
  - en FFA **cualquier rival** es válido para los ataques de un objetivo (`normal`, `any`, `adjacentFoe` y `adjacentAlly` cuentan como `normal`);
  - el parser acepta ±1…±4;
  - las posiciones **no se desplazan** cuando alguien es eliminado: su hueco queda vacío.
- **Protocolo:**
  - justo después de `|gametype|freeforall` el motor emite `|playercount|N`;
  - `|player|`, `|teamsize|` y `|poke|` funcionan para p5–p8;
  - `|split|pK` funciona para K ≤ 8;
  - los canales de `extractChannelMessages` y `getPlayerStreams` cubren p1–p8.

## 6. Servidor
- **Ranuras:** `p1..p8` en `server/room-battle.ts`, `rooms.ts`, `sockets.ts` (canales) y `/addplayer` (hasta `playerCount`).
- **Reto con 8 puestos.** El formato lleva `Player Count = 8` en su ruleset (por eso un código que cambie el número de jugadores usa `!!Player Count = N`). `/challenge usuario, gen9randomroyale@@@...` crea la batalla con los puestos vacíos (`delayedStart: 'multi'`) y el que reta invita con «Add Player» (`/addplayer`).
- **Líder (`RoomBattle#royaleLeaderId`, `royaleLeader()`, `royalePassLeader()`).** Al principio, quien reta (`p1`). Si sale del juego (`leaveGame`) o de la sala (`onLeave`) antes de empezar, pasa a otro jugador al azar, mejor uno que esté en la sala, y se anuncia en el registro.
- **Cambiar reglas (`RoomBattle#royaleSetRules`).** Solo el líder y antes de empezar: cambia `battle.format`, sustituye el simulador (`royaleRestartSim`) y le vuelve a mandar los jugadores que ya entraron. Si luego se llenan los 8 puestos, empieza sola con las reglas nuevas.
- **Empezar antes (`RoomBattle#royaleStartNow`, `server/room-battle.ts`).** Solo el líder, sin empezar, con 2 o más jugadores conectados. El simulador aún no ha arrancado (espera todos los puestos), así que se **sustituye** por uno nuevo con `royaleFormatForPlayers(format, N)` (añade `!!Player Count = N`), y los jugadores pasan a `p1..pN` en su orden. `listen()` ignora el stream viejo. Los botones «Empezar ya» y «⚙ Reglas» (`/royalepanel <sala> <código>`, comando del cliente) los dibuja `sendInviteForm` (`royaleStartHTML`) solo para el líder y se refresca con cada entrada o salida.
- **Comandos (`/royale`, plugin `server/chat-plugins/royale.ts`):**

| Comando | Qué hace |
|---|---|
| `/royale start` | dentro de la batalla: el líder la empieza ya con los jugadores que hay |
| `/royale setrules <código>` | dentro de la batalla, antes de empezar: el líder cambia las reglas (se anuncian en el registro) |
| `/royale rules [código]` | describe un código, o las reglas de la batalla actual |
| `/royale save <nombre>[, <código>]` · `/royale load <nombre>` · `/royale presets` · `/royale deletepreset <nombre>` | presets por usuario en `config/chat-plugins/royale-presets.json` (máximo 20 por usuario); sin código guarda las reglas de la batalla |

- El panel del cliente abre el formulario de reto (`challenge-<usuario>`) con el código ya puesto. Abierto con `/royalepanel <sala> <código>`, edita las reglas de esa sala de espera y las manda con `/royale setrules`.

## 7. Cliente (fase 2, después)
- 4 Pokémon arriba y 4 abajo, sin barra horizontal si cabe.
- Color por jugador; etiqueta «Especie · Jugador».
- Velocidad de animación ×1/×2/×3.
- Panel de creación con «Recomendado» y globos explicativos.

## 8. Reglas de trabajo para los agentes
- Cada agente trabaja **solo en su worktree** y **solo en sus archivos** (ver el prompt). Sin `git add`, sin `commit`, sin `stash`.
- Cada cambio en un archivo del Showdown original lleva `// Royale:`.
- Compilar con `node build`. Tests de un archivo: `npx mocha --no-config --ui bdd --reporter dot --exit test/main.js <archivos>` (sin `--no-config`, `.mocharc.json` añade la suite entera). Suite rápida completa: `npx mocha` (≈12 s). Antes de terminar: `npx tsc --noEmit -p .` y `npx oxlint <archivos tocados>`.
- No editar `sets.json`, `learnsets.ts` ni `pokedex.ts`.
- Al terminar, informe breve con: archivos tocados, decisiones tomadas, qué falta y los resultados de tests, tsc y lint.
