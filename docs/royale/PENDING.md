# Random Royale — pendientes

## ▶ Para continuar
- **Estado (2026-12-09):** **fase 1 terminada e integrada** en la rama `royale` del servidor, sin commit. Suite rápida: 2787 pasan; tsc y oxlint limpios. Las partidas de IA de 2–8 jugadores terminan en ≈28–40 turnos y usan Mega, Z, Dynamax y Tera.
- **Siguiente paso: fase 2, el cliente** (`~/Projects/pokemon-showdown-clien-Jt`, rama `royale`). Hay que esperar el visto bueno del usuario, que vigila el gasto de tokens. Contrato del protocolo en `CONTRACT.md` §5. Trabajo:
  - el protocolo `|playercount|`;
  - `Side` hasta p8;
  - escena de 4+4;
  - etiquetas «Especie · Jugador» con color;
  - selector de objetivo para cualquier rival;
  - velocidad ×1/×2/×3;
  - panel de creación.
- **Pendientes técnicos:**
  - simulador de balance de niveles entre eras (fase 1.6);
  - decidir Primal (Orbes) y Mega Rayquaza (necesitaría `+Past`);
  - el desempate de Endless Battle en FFA da la victoria al rival emparejado;
  - Alcance cercano está implementado pero desactivado y fuera del panel.
- **Worktrees** `.claude/worktrees/{engine,mod,gen,server}`, ya integradas: se pueden borrar con `git worktree remove` y `git branch -D royale-*` cuando el usuario haga commit.
- **Al terminar todo el proyecto:** borrar la copia vieja `~/Projects/pokemon-showdown-client-J`.
- **Despliegue:** en el servidor del amigo, con Cloudflare, igual que PokeFocus (fase 3).

## Historial
- 2026-12-08: análisis del repo con 2 agentes (motor y random/servidor); creados `CLAUDE.md`, las notas de carpeta y el plan.
- 2026-12-08: primera ronda de respuestas: 8 jugadores en 2 filas, equipo de 6, mecánica según la era y anti-alianzas seleccionables. Análisis del cliente e investigación (Champions solo tiene Mega). PLAN v2.
- 2026-12-08: segunda ronda de respuestas (eras 5–9, cliente 4+4 con ×2/×3, límite (a), despliegue igual que PokeFocus). Contrato v1. 4 agentes lanzados.
- 2026-12-08/09: Alcance cercano desactivado por decisión del usuario. VS Code se cerró por falta de CPU; agentes reanudados de uno en uno. Fase 1 integrada: reglas inlined en `data/rulesets.ts`, borrado un `dist/` viejo que pisaba las reglas, texto traducible restaurado.
