# Random Royale — pendientes

## ▶ Para continuar
- **Estado (2026-12-09):**
  - **Todo con commit y push (2026-12-09):** servidor `aa0cd59c8` y cliente `a2f97688`, rama `royale` en `origin` de los dos repos. La prueba en vivo la dio por buena el usuario. `royale-dev/` del cliente sigue fuera de git.
  - Fase 1 (servidor): commit `132049983`.
  - Reto: el reto abre 8 puestos y quien reta empieza cuando quiera con 2 o más (`RoomBattle#royaleStartNow`); se quitó la sala de espera del chat (decisión del 2026-12-09, PLAN §1). Ruleset con `Player Count = 8`.
  - Cuarta ronda (PLAN §1): líder de la sala de espera con «⚙ Reglas» y `/royale setrules`, relevo al azar si sale; «Configurar Random Royale» en el formulario de reto; globos del panel que ya no se cortan; entrenadores sin tarjeta, barra de color ni resaltado (solo brilla el Pokémon señalado). La sala de espera muestra a todos las reglas actuales (`describeRules` del plugin); «⚙ Reglas» y «Configurar Random Royale» abren siempre un panel nuevo (cierran el que hubiera abierto). Probado en vivo con Firefox headless y bots (`scratchpad/bots/bots.js`, `scratchpad/live/leader.js` y `cfgbtn.js`).
  - **Fase 2 (cliente) hecha**, en `~/Projects/pokemon-showdown-clien-Jt` (rama `royale`):
    - escena de 2 filas para hasta 8 jugadores, colores por jugador y etiquetas;
    - selector de cualquier objetivo;
    - panel `src/panel-royale.tsx` (ruta `royale-create`);
    - velocidad ×1/×2/×3 (`PS.prefs.royalespeed`);
    - Dynamax a 1,3× en FFA.

    `npm test` del cliente pasa. Herramientas de desarrollo en `royale-dev/` (ignorado por git): `serve.js`, `shot.sh`, `viewer.html` y `panel.html`.
- **Siguiente paso:** lo que pida el usuario de la lista de pendientes técnicos, o el despliegue (fase 3). Para probar en local: servidor, cliente y bots como se explica abajo, y en `config/config.js` poner `noguestsecurity` y `nothrottle` a `true` solo mientras dure la prueba (ahora están en `false`).
  - Cómo levantar el cliente: servirlo **desde su raíz web**, `python3 -m http.server 8091 --directory play.pokemonshowdown.com`, y abrir `http://127.0.0.1:8091/testclient-new.html?~~localhost:8000`. Abierto como `file://` o desde otra carpeta, el worker de conexión (`/js/...`) no carga.
  - Nombres en local: `exports.noguestsecurity = true` en `config/config.js` (local, fuera de git; ahora en `false`: activarlo solo para probar). El cliente, con servidor `localhost`/`127.0.0.1`, manda `/trn nombre` sin pasar por el servidor de cuentas (`client-main.ts`, `changeName`).
  - Para el despliegue: decidir cómo eligen nombre los jugadores (servidor de login de PS o `noguestsecurity`).
- **No probado en vivo:**
  - el envío real de comandos desde el panel y la ventana emergente junto al elemento correcto;
  - los globos de ayuda al pasar el ratón o con el teclado;
  - los botones de objetivo con un servidor real;
  - el desplazamiento horizontal con ventanas estrechas.
- **Pendientes técnicos:**
  - simulador de balance de niveles entre eras (fase 1.6);
  - decidir Primal (Orbes) y Mega Rayquaza (necesitaría `+Past`);
  - el desempate de Endless Battle en FFA da la victoria al rival emparejado;
  - Alcance cercano está implementado pero desactivado y fuera del panel.
  - Cliente: «Battle started between A and B!» solo nombra a dos jugadores en FFA.
  - Si el líder recarga la página, sale de la sala y pierde el liderazgo (pasa a otro jugador).
  - Animaciones de movimiento entre filas: solo se revisaron fotogramas fijos.
- **Worktrees** `.claude/worktrees/{engine,mod,gen,server}`, ya integradas: se pueden borrar con `git worktree remove` y `git branch -D royale-*` cuando el usuario haga commit.
- **Al terminar todo el proyecto:** borrar la copia vieja `~/Projects/pokemon-showdown-client-J`.
- **Despliegue:** en el servidor del amigo, con Cloudflare, igual que PokeFocus (fase 3).

## Historial
- 2026-12-08: análisis del repo con 2 agentes (motor y random/servidor); creados `CLAUDE.md`, las notas de carpeta y el plan.
- 2026-12-08: primera ronda de respuestas: 8 jugadores en 2 filas, equipo de 6, mecánica según la era y anti-alianzas seleccionables. Análisis del cliente e investigación (Champions solo tiene Mega). PLAN v2.
- 2026-12-08: segunda ronda de respuestas (eras 5–9, cliente 4+4 con ×2/×3, límite (a), despliegue igual que PokeFocus). Contrato v1. 4 agentes lanzados.
- 2026-12-08/09: Alcance cercano desactivado por decisión del usuario. VS Code se cerró por falta de CPU; agentes reanudados de uno en uno. Fase 1 integrada: reglas inlined en `data/rulesets.ts`, borrado un `dist/` viejo que pisaba las reglas, texto traducible restaurado.
- 2026-12-09: fase 2 (cliente) con 2 agentes Sonnet, de uno en uno: escena y protocolo; panel, velocidad y Dynamax. Verificado con capturas en Firefox headless.
- 2026-12-09: prueba en vivo. Login local con `/trn`. El usuario pidió entrar por reto con 8 puestos y empezar antes con 2 o más; hecho sin agentes, con la sala de espera del chat quitada. Verificado con 3 jugadores en Firefox headless. Distribución nueva para la escena ancha: controles a la izquierda y registro a la derecha, cada uno con su desplazamiento (`panel-battle.tsx`, `.rr-controls-pane`). Bots de prueba en el scratchpad (`bots/bots.js`). El límite de 12 batallas cada 3 minutos por IP afecta a las pruebas locales (todo sale de 127.0.0.1). Activado `nothrottle` en `config/config.js` (local; **volver a `false` al acabar**, igual que `noguestsecurity`). Añadidos velocidad ×1.5 y la regla visual `Royale Trainers` (opción «Entrenadores» del panel, desactivada por defecto): columnas de 380 px; cada jugador se dibuja como en el FFA clásico (nombre, entrenador y 3×2 Pokéballs) en lugar de la placa, sin repetir el nombre bajo el Pokémon, y la escena pasa a 520 px de alto (`BattleScene#wideRow`). El fondo de la escena ancha estira solo la parte central (640×360) que se ve en una batalla normal, no la imagen entera (`updateFrame`).
- 2026-12-09: cuarta ronda (líder, «⚙ Reglas», config desde el reto, entrenadores sin resaltado). Prueba en vivo aprobada; `noguestsecurity` y `nothrottle` vueltos a `false`; commit y push de los dos repos (servidor `aa0cd59c8`, cliente `a2f97688`).
