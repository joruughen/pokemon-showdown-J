# server/: salas, batallas y plugins

- `room-battle.ts`: `RoomBattlePlayer` (`:59`), `RoomBattle` (`:504`) con los campos `p1..p4` (`:530`), `playerCap = format.playerCount` (`:561`), `addPlayer` (`:1157`), `joinGame` (`:664`, arranca cuando se llenan los puestos).
- `room-game.ts`: base de juegos con jugadores. `rooms.ts`: `createBattle` (`:2203`).
- Retos: `/challenge` (`chat-commands/core.ts:1520`) → `ladders.ts`. Puestos 3 y 4 con `/invitebattle` (`core.ts:1195`, solo `p1..p4` en `:1203`).
- Configuración compartible: `/buildformat` y `/makecustomchallenge` (`chat-commands/info.ts:3239`, `:2891`). No existen presets guardados.
- `chat-plugins/`: comandos y **páginas HTML** que el cliente oficial dibuja sin cambios. Ejemplos de juego con lobby: `mafia.ts`, `uno.ts`. Una página se exporta con `export const pages`.
- `sockets.ts:261`: canales `[0..4]`, solo hasta 4 jugadores.

## Royale
- Ranuras `p1..p8`: `room-battle.ts` (`MAX_BATTLE_PLAYERS`, `slotForNum`, `numForSlot`, `getPlayerBySlot`), `rooms.ts`, `sockets.ts` (canales 0–8) y `/addplayer`.
- Reto con 8 puestos y «Empezar ya»: `RoomBattle#royaleStartNow`, `royaleStartHTML` y `royaleFormatForPlayers` en `room-battle.ts`. Líder de la sala de espera (`royaleLeader`, `royalePassLeader`) y cambio de reglas antes de empezar (`royaleSetRules`). Comandos en `chat-plugins/royale.ts` (`/royale help`). No hay sala de espera en el chat.
- Presets: `config/chat-plugins/royale-presets.json`, máximo 20 por usuario.
- Tests: `test/server/royale.js` (retos que empiezan antes con 2, 3, 5 y 7 jugadores, y con los 8; líder y `/royale setrules`).
- Textos traducibles (`this.TL`): no cambiar los originales. Si no, hay que tocar todas las carpetas de `translations/`.
