// Royale: mod for [Gen 9] Random Royale (FFA, 2–8 players, multi-era random sets).
// Contract: docs/royale/CONTRACT.md. Self-contained (no imports); the rule behaviours
// (Harass, Revenge, Bounty, Storm, Era Traits) are on* handlers of the rules in that same file.

// Royale: which gimmick each era's Pokémon can bring (contract §2). Era 5 has none.
const ERA_GIMMICKS: { [era: number]: readonly string[] } = {
	5: [],
	6: ['mega'],
	7: ['mega', 'z'],
	8: ['dynamax'],
	9: ['tera'],
};
const ALL_GIMMICKS = ['mega', 'z', 'dynamax', 'tera'];

/**
 * Whether `pokemon` may use `gimmick`: it has to be enabled in `Royale Gimmicks` (all four if the rule is absent)
 * AND match the Pokémon's era (set.royaleEra, missing = 9). Also enforces "one gimmick per Pokémon, forever"
 * for Tera <-> Dynamax (Mega/Z already exclude the rest in the engine).
 */
function royaleGimmickAllowed(battle: Battle, pokemon: Pokemon, gimmick: 'mega' | 'z' | 'dynamax' | 'tera') {
	const rule = battle.ruleTable.valueRules.get('royalegimmicks');
	const enabled = rule === undefined ? ALL_GIMMICKS : rule.split('/').map(g => g.trim().toLowerCase());
	if (!enabled.includes(gimmick)) return false;
	const era = Number((pokemon.set as any)?.royaleEra);
	if (!(ERA_GIMMICKS[ERA_GIMMICKS[era] ? era : 9]).includes(gimmick)) return false;
	if (gimmick === 'dynamax' && pokemon.terastallized) return false;
	if (gimmick === 'tera' && (pokemon.m.royaleDynamaxed || pokemon.volatiles['dynamax'])) return false;
	return true;
}

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',

	// Royale: Dynamax works outside Gen 8 in this mod. The base Side constructor starts with
	// `dynamaxUsed = (gen !== 8)`, so reset it right before the battle begins (once per side per battle).
	start() {
		if (!this.deserialized && !this.started) {
			for (const side of this.sides) {
				if (side) side.dynamaxUsed = false;
			}
		}
		(Object.getPrototypeOf(this) as Battle).start.call(this);
	},

	runAction(action: Action) {
		// Royale: one gimmick per Pokémon, forever. A Pokémon that Dynamaxes can never Terastallize.
		if (action.choice === 'runDynamax') {
			action.pokemon.m.royaleDynamaxed = true;
			action.pokemon.canTerastallize = null;
		}
		return (Object.getPrototypeOf(this) as Battle).runAction.call(this, action);
	},

	// Royale: a gimmick is only offered if it is enabled in `Royale Gimmicks` AND matches the Pokémon's era
	// (6: Mega, 7: Mega/Z, 8: Dynamax, 9: Tera, 5: none). See royaleGimmickAllowed above.
	actions: {
		canMegaEvo(pokemon) {
			if (!royaleGimmickAllowed(this.battle, pokemon, 'mega')) return null;
			return (Object.getPrototypeOf(this) as BattleActions).canMegaEvo.call(this, pokemon);
		},
		// Ultra Burst needs a Z-Crystal (Ultranecrozium Z), so it follows the Z gimmick (era 7)
		canUltraBurst(pokemon) {
			if (!royaleGimmickAllowed(this.battle, pokemon, 'z')) return null;
			return (Object.getPrototypeOf(this) as BattleActions).canUltraBurst.call(this, pokemon);
		},
		canZMove(pokemon) {
			if (!royaleGimmickAllowed(this.battle, pokemon, 'z')) return;
			return (Object.getPrototypeOf(this) as BattleActions).canZMove.call(this, pokemon);
		},
		// side.chooseMove asks for the Z-move directly (without canZMove), so gate it here too
		getZMove(move, pokemon, skipChecks) {
			if (!skipChecks && !royaleGimmickAllowed(this.battle, pokemon, 'z')) return;
			return (Object.getPrototypeOf(this) as BattleActions).getZMove.call(this, move, pokemon, skipChecks);
		},
		canTerastallize(pokemon) {
			if (!royaleGimmickAllowed(this.battle, pokemon, 'tera')) return null;
			return (Object.getPrototypeOf(this) as BattleActions).canTerastallize.call(this, pokemon);
		},
	},

	side: {
		// Royale: the base method is Gen 8 only (and, in Multi Battles, alternates players)
		canDynamaxNow(): boolean {
			return !this.dynamaxUsed;
		},
	},

	pokemon: {
		getDynamaxRequest(skipChecks?: boolean) {
			if (!skipChecks && !royaleGimmickAllowed(this.battle, this, 'dynamax')) return;
			return (Object.getPrototypeOf(this) as Pokemon).getDynamaxRequest.call(this, skipChecks);
		},
	},
};
