# data/: datos, reglas y mods

- `rulesets.ts`: todas las reglas y cláusulas. Una regla con `on*` (por ejemplo `onModifyDamage` u `onResidual`) se registra como efecto de campo y corre en toda la batalla. Una regla con valor declara `hasValue` + `onValidateRule`, y se lee con `this.ruleTable.valueRules.get('id')`. Referencias: `NatDex Mod` (`:103`), `Dynamax Clause` (`:1586`), `Terastal Clause` (`:1607`), `Min Source Gen` (`:1640`), `Max Team Size` (`:2057`).
- `mods/<mod>/`: hereda de otro mod (`scripts.ts` → `inherit`) y puede tener su propio `rulesets.ts`. Ejemplo de Dynamax en gen 9: `mods/gen9touhoumons/scripts.ts`. Ejemplo de override de `Battle.start()`: `mods/randomroulette/scripts.ts`.
- **No leer enteros** `moves.ts`, `items.ts`, `abilities.ts`, `pokedex.ts`, `learnsets.ts`, `formats-data.ts`: usa `grep -n "^\tnombre:"` y una lectura por rango.

## Royale
- Reglas Royale: en `rulesets.ts`, bloque `// Royale: begin … end`. No pueden ir en un archivo aparte porque los datos no pueden importar nada, ni en el `rulesets.ts` del mod porque los códigos `@@@` se validan contra la dex base.
- Mecánicas especiales (Dynamax en gen 9, la mecánica según la era, el bloqueo Tera↔Dynamax): `mods/royale/scripts.ts`.
- El motor ya soporta N jugadores: Cambio de Banda, Púas Tóxicas, Red Viscosa, Alboroto y G-Max Wind Rage están adaptados.
