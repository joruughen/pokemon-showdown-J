# Random Royale — plan de diseño (v2)

> **Estado: APROBADO** (2026-12-08, segunda ronda de respuestas). Fase 1 en curso con 4 agentes; contrato en `docs/royale/CONTRACT.md`.

Random battle **todos contra todos para 2–8 jugadores**. El anfitrión elige de qué **generaciones** salen los Pokémon. Cada Pokémon trae la **mecánica especial de su generación** (Mega, Z, Dynamax o Tera). La configuración se guarda y se comparte.

Repos:
- servidor y motor: este repo;
- cliente: fork de `smogon/pokemon-showdown-client`, clonado en `~/Projects/pokemon-showdown-clien-Jt`.

---

## 1. Decisiones del usuario (2026-12-08)
- **Jugadores:** máximo **8**. El motor se extiende de 4 a N ≤ 8.
- **Pantalla:** **dos filas**, arriba y abajo, como el modo actual de 4 jugadores pero más ancha: 4 arriba y 4 abajo. Si no cabe, barra de desplazamiento horizontal. **No en círculo.**
- **Objetivo:** cualquier Pokémon puede atacar a cualquier otro.
- **Equipo:** siempre **6** Pokémon (descartado achicar el equipo).
- **La generación es la «era» del Pokémon.** Si eliges gen 7, 8 y 9:
  - los Pokémon de gen 7 salen con sus sets de random de gen 7 y pueden traer Mega o Z;
  - los de gen 8 pueden hacer Dynamax o Gigamax;
  - los de gen 9 traen Tera.
  
  Las mecánicas se activan o desactivan al crear la partida. Que te toquen depende de la suerte.
- **Mínimos garantizados:** al crear, el anfitrión puede exigir «al menos N Pokémon por equipo con Mega / Z / Dynamax / Tera».
- **Anti-alianzas:** **todas seleccionables** al crear. Vienen marcadas por defecto con la etiqueta **«Recomendado»**, y al pasar el ratón aparece un globo que explica cada una.
- **No se aplica el límite de «una mecánica por partida».** En la misma partida se pueden usar Dynamax, Mega y Tera. Falta confirmar si son una de cada por jugador; ver §9.

**Segunda ronda (2026-12-08):**
- **Eras soportadas: 5, 6, 7, 8 y 9.** Las primeras generaciones se dejan para más adelante. No existen datos de gen 10 en Showdown; los «Rasgos de era» de gen 1–3 (físico/especial por tipo, críticos por Velocidad) quedan fuera por ahora.
- **Especies únicas:** se añade, pero **desmarcada** por defecto.
- **Cliente:** 4 Pokémon arriba y 4 abajo, bien encajados en la pantalla; barra horizontal solo si no caben. Añadir **velocidad de animación ×1/×2/×3** para acortar las rondas. Se puede atacar a cualquiera.
- **Límite por jugador:** (a) cada mecánica una vez por jugador y batalla.
- **Rasgos de era:** sí, como opción activada por defecto.
- **Peso de las eras:** igual por defecto y configurable (`Royale Era Weights = equal|species`).
- **Despliegue:** servidor de un amigo, dominio con Cloudflare, igual que PokeFocus.
- **GitHub:** fork del cliente en la cuenta del usuario; rama `royale` en ambos repos; sin commits hasta que lo pida.
- **Nombre:** «Random Royale».
- **Agentes:** hasta 4 a la vez.

**Tercera ronda (2026-12-09, tras la prueba en vivo):**
- **Se entra por reto**, no por una sala de espera en el chat: el reto de Random Royale abre la batalla con **8 puestos** (4 arriba y 4 abajo) y el que reta **puede empezar cuando quiera con 2 o más** («Empezar ya»). Si se llenan los 8, empieza sola.
- **Solo por invitación:** el que reta añade a los demás con «Add Player» y el invitado acepta.
- **Se quita la sala de espera del chat** (`/royale new/join/leave/kick`, página `view-royale-*`). El panel «Crear Random Royale» pasa a abrir el reto con las reglas elegidas; los presets y el código se mantienen.

**Cuarta ronda (2026-12-09):**
- **Líder de la sala de espera:** quien reta la dirige: solo él cambia las reglas (botón «⚙ Reglas», abre el panel) y empieza. Si sale de la batalla o de la sala antes de empezar, otro jugador al azar pasa a dirigirla (prefiere a uno que esté en la sala). Invitar puede cualquier jugador.
- **Retar desde «Find a user»:** con Random Royale elegido, el formulario de reto tiene «Configurar Random Royale», que abre el panel con ese rival.
- **Entrenadores** (regla `Royale Trainers`, opcional, apagada por defecto): bloque de entrenador estilo FFA clásico, escena más ancha y alta, y sin tarjeta ni barra de color en las barras de vida.

---

## 2. Qué dice el código (resumen del análisis)

**Servidor y motor:**
- Están fijos en 4 lados (`SideID`, `playerCount: 2|4`, emparejamiento `foe`, canales del stream, campos `p1..p4`).
- Los objetivos usan posiciones relativas con un máximo de ±3.
- Dynamax solo funciona en gen 8, y Tera solo en gen 9.
- Tera+Dynamax en el mismo Pokémon no está bloqueado.

**Cliente (fork):**
- Lienzo fijo de 640×360.
- `pos()` sitúa los Pokémon con constantes; solo admite 3 posiciones por fila.
- Hay 2 cajas de entrenador por lado y `sideid` es `p1..p4`.
- El selector de objetivo **desactiva los no adyacentes**.
- Los botones muestran solo el mote del Pokémon, no su dueño.
- Los botones de Mega, Z, Dynamax y Tera **ya conviven** en el menú, sin comprobar la generación: el cliente no necesita cambios ahí.
- No existe un lobby para N jugadores.
- Se trabaja en el cliente nuevo (Preact, `src/panel-*.tsx`). El viejo (`src/oldclient`) no se toca.

Detalle con `archivo:línea` en las notas de carpeta y en §8.

---

## 3. Mezclar mecánicas de generaciones: qué se puede y qué no

**Qué han hecho otros** (investigación del 2026-12-08):

| Quién | Mecánicas | Límite |
|---|---|---|
| **Pokémon Champions** | **Solo Mega** (sin Z, Dynamax ni Tera) | 1 Mega por batalla. Todos a nivel 50, con «stat points» en vez de EV/IV y reglamentos que rotan |
| National Dex de Showdown | Mega, Z y Tera juntos | Una por Pokémon y una de cada por lado |
| Pokémon Unbound (fangame) | Mega, Z y Dynamax | Separadas por formato; la modalidad «sin restricciones» permite las tres |
| Mezastar (arcade oficial) | Mega, Z y Dynamax | 1 Dynamax por batalla y 1 Mega y 1 Z por sesión |

Nadie mezcla las **reglas base** de varias generaciones en una misma batalla. Las mecánicas especiales sí se mezclan, y lo haremos.

**Por qué no se puede mezclar todo:**
- Hay reglas que deciden cómo interactúan **dos** Pokémon: la tabla de tipos, la fórmula de daño, la duración del clima, el sueño o la parálisis.
- Si un Pokémon de gen 1 ataca a uno de gen 9 hace falta una sola respuesta. Por ejemplo: ¿existe el tipo Hada? ¿Fantasma le hace daño a Psíquico? ¿Contra qué estadística golpea un ataque «Especial» de gen 1?
- Esas reglas son **comunes**, las de gen 9.

**Lo que sí es de cada Pokémon y puede venir de su era (propuesta «Rasgos de era»):**

| Rasgo | Eras |
|---|---|
| Set de su random (movimientos, objeto y habilidad de esa gen: Retribución, Poder Oculto, Persecución…) | todas |
| Mecánica especial de su era | 6 (Mega), 7 (Mega/Z), 8 (Dynamax/Gigamax), 9 (Tera) |
| Tipos y estadísticas base de esa gen (Clefairy Normal en gen 1–5; «Especial» único en gen 1 → AtEsp = DefEsp) | todas |
| Categoría física/especial según el tipo del movimiento, para sus propios ataques | 1–3 |
| Críticos según su Velocidad | 1 |
| Sin habilidad | 1–2 |
| Sin objeto | 1 |

**Equilibrio:** cada set llega con el nivel que tenía en su gen, pero esos niveles se calcularon para su propio entorno. Se ajustan como lo hace Showdown con sus random:
- si la tasa de victorias se aleja del 50 % de forma significativa, el Pokémon sube o baja 1 nivel;
- se aplica primero con simulaciones de IA (fase 1) y luego con partidas reales.

El reporte va en `docs/royale/balance-report.md`.

---

## 4. Mecánicas especiales
- **Quién la tiene:**
  - gen 6–7: si el set es Mega y lleva su piedra;
  - gen 7: si el set es «Z-Move user» y lleva su cristal;
  - gen 8: cualquiera puede hacer Dynamax, y Gigamax si su set lo es;
  - gen 9: todos traen tipo Tera;
  - gen 1–5: ninguna.
- **Un Pokémon, una mecánica.** Hay que añadir el bloqueo Tera+Dynamax; el resto ya existe.
- **Mecánica desactivada:** su set no sale. Por ejemplo, sin Mega, en gen 7 solo salen sets sin piedra.
- **Mínimos garantizados:** regla `Royale Min = mega:1/dmax:0/…`. El generador elige primero esos Pokémon de una era que tenga esa mecánica.
- **Pendiente:** el límite por jugador (§9.1).

---

## 5. Pantalla del cliente (fork)
- **Lienzo ancho** de unos 1100–1300 px, con contenedor `overflow-x: auto` en vez de escalar.
- **Posiciones:**
  - fila inferior: p1, p3, p5, p7;
  - fila superior: p2, p4, p6, p8;
  - la columna es `floor(n/2)` y la fila `n % 2`, el mismo esquema que hoy;
  - quien mira siempre se ve abajo.
- Barras de vida separadas al menos ~165 px. Una caja de entrenador por jugador, junto a su barra.
- Selector de objetivo:
  - todos los rivales son elegibles;
  - el servidor pasa a índices absolutos de jugador;
  - la vista previa de equipos se adapta a 8.

**Dos Charizard:**
- cada jugador tiene un **color**;
- la barra de vida, el botón de objetivo y el globo muestran **«Charizard · Jorge»** con su color;
- pasar el ratón por el botón resalta a ese Pokémon en la escena;
- el registro dice «el Charizard de Jorge».

Además está la regla opcional **Especies únicas** (marcada como recomendada): ninguna especie se repite en la partida. Sobran especies: hay 146–574 por era y se usan 48.

---

## 6. Anti-alianzas
Todas son reglas que se marcan con una casilla al crear la partida: vienen activadas con la etiqueta «Recomendado» y un globo explicativo.

| Regla | Qué hace |
|---|---|
| **Acoso** | Si varios jugadores dañan al mismo Pokémon en un turno, cada atacante extra pega menos: 100 / 75 / 50 / 35 % |
| **Venganza** | +25 % de daño contra quien te dañó este turno o el anterior |
| **Remate** | Quien debilita a un Pokémon cura el 25 % de los PS de su activo |
| **Tormenta** | Desde el turno N (20 por defecto), daño a todos al final de cada turno, que crece con el tiempo |
| ~~**Alcance cercano**~~ (descartado por el usuario el 2026-12-08: los ataques de área golpean a todos; la regla existe pero está desactivada y no sale en el panel) | Los ataques de área (Terremoto, Surf…) solo golpean a los Pokémon de columnas vecinas (±1, en ambas filas). Los ataques de un objetivo alcanzan a cualquiera |
| **Especies únicas** | Sin especies repetidas en la partida |

---

## 7. Crear, guardar y compartir
- **Panel «Crear Random Royale»** en el cliente (modal en Preact):
  - eras 1–9;
  - mecánicas y mínimos;
  - rasgos de era;
  - anti-alianzas con «Recomendado» y globo;
  - número de jugadores;
  - invitar jugadores.
- **Guardar:** con nombre (presets en el servidor) y **Copiar código**, que es la cadena `gen9randomroyale@@@reglas`.
- El servidor valida la cadena. También funciona en `/challenge` y `/tour rules`.
- **Sala de espera = la batalla del reto** (decisión del 2026-12-09, §1): 8 puestos, invitaciones con «Add Player» y «Empezar ya» y «⚙ Reglas» para quien dirige la sala (quien retó, o quien lo sustituyó). La sala de espera del chat se quitó.

---

## 8. Fases

### Fase 1 — Motor N jugadores + Royale en el servidor
Se prueba con tests y simulaciones, sin interfaz.

| # | Trabajo | Dónde |
|---|---|---|
| 1.1 | **Motor a N ≤ 8:** `SideID` hasta p8, `playerCount` desde el formato, sin `foe` en FFA, índices absolutos para objetivos, divisor de `speedOrder`, canales del stream, `state.ts`, movimientos que usan `side.foe`, copias de `start()` en los mods | `sim/`, `data/moves.ts`, `data/abilities.ts` (con `// Royale:`) |
| 1.2 | **Mod royale:** Dynamax en gen 9, bloqueo Tera+Dynamax, límite de mecánicas, rasgos de era | `data/mods/royale/` |
| 1.3 | **Reglas:** eras, mecánicas, mínimos, anti-alianzas, Tormenta, especies únicas | `data/mods/royale/rulesets.ts` |
| 1.4 | **Generador por eras:** usa los generadores de gen 1–9, convierte el set al motor gen 9 NatDex, asigna la mecánica y comparte las especies usadas entre los equipos | `data/random-battles/royale/` |
| 1.5 | **Formato y servidor:** ranuras `p1..p8`, `/addplayer`, canales de sockets, lobby, presets | `config/formats.ts`, `server/` |
| 1.6 | **Tests y simulador de balance** con 8 IA | `test/`, `tools/royale-sim.ts` |

### Fase 2 — Cliente (fork)
Protocolo con número de jugadores, `Side` hasta N, escena de 2 filas con desplazamiento, etiquetas con el dueño, selector de objetivo, vista previa de 8 equipos y panel de creación con globos.

### Despliegue (decisiones del usuario, 2026-12-08)
- **Dirección:** `https://showdownr.helicocraft.com`, en el servidor del amigo (`averagesv`, Ubuntu 24.04), por un túnel de Cloudflare como `pokefocus.helicocraft.com`. Un subdominio de dos niveles no lo cubre el certificado gratis de Cloudflare.
- **Nombres:** libres y sin contraseña (`noguestsecurity`). El servidor de cuentas oficial no sirve desde otro dominio. El cliente manda `/trn nombre` directamente a cualquier servidor con `registered: false` (`client-main.ts`, `changeName`).
- **Cliente:** `testclient-new.html` fuera de `localhost` se conecta por HTTPS (443) al mismo dominio con `registered: false`. Los datos (Pokédex, sprites) siguen viniendo de `play.pokemonshowdown.com`, como en local.
- **Servidor:** `config/config.js` de producción con `bindaddress = '127.0.0.1'` (solo el túnel llega), `proxyip = ['127.0.0.0/8']` (IP real de cada jugador desde `X-Forwarded-For`) y `noguestsecurity = true`; `nothrottle` sigue en `false`.
- **Cómo se monta:** el usuario pega los comandos en el servidor (sin dar acceso SSH). Un servidor web local sirve el cliente en `/` (`/` → `testclient-new.html`) y pasa `/showdown/` al servidor de PS en `127.0.0.1:8000`; el túnel apunta a ese servidor web. Servicios con systemd. Node ≥ 24.12 (lo pide la compilación del cliente; el servidor pide ≥ 22.18).

### Fase 3 — Extras
El Público (votan los eliminados), marcador y reglamentos rotativos al estilo de Champions.

Agentes: máximo 2 a la vez. Primero 1.1 junto con 1.4; luego 1.2+1.3 junto con 1.5; después 1.6. La fase 2 puede empezar cuando el protocolo de 1.1 esté fijado.

---

## 9. Preguntas abiertas
Resueltas el 2026-12-08 (ver §1, segunda ronda).
