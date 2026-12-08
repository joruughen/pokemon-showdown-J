/**
 * Random Royale team generator ([Gen 9] Random Royale, mod 'royale').
 *
 * Every team member is drawn from one "era" (generation 5–9) and built by THAT era's own
 * random-battle generator (gen5…gen9 teams.ts + sets.json), so its moves, item, ability and level
 * are the ones its era would give it. The set is then converted to the names of the gen 9 royale
 * dex and tagged with `royaleEra`, which the mod reads in battle.
 *
 * Contract: docs/royale/CONTRACT.md (§1 rules, §2 eras and gimmicks).
 */
import { Dex } from '../../../sim/dex';
import type { PRNG, PRNGSeed } from '../../../sim/prng';
import { RandomTeams } from '../gen9/teams';
import { RandomGen8Teams } from '../gen8/teams';
import { RandomGen7Teams } from '../gen7/teams';
import { RandomGen6Teams } from '../gen6/teams';
import { RandomGen5Teams } from '../gen5/teams';

export type RoyaleEra = 5 | 6 | 7 | 8 | 9;
export type RoyaleGimmick = 'mega' | 'z' | 'dynamax' | 'tera';

export interface RoyaleSet extends RandomTeamsTypes.RandomSet {
	royaleEra: RoyaleEra;
}

export const ROYALE_ERAS: readonly RoyaleEra[] = [5, 6, 7, 8, 9];
export const ROYALE_GIMMICKS: readonly RoyaleGimmick[] = ['mega', 'z', 'dynamax', 'tera'];
/** Eras whose sets can bring each gimmick (contract §2). */
export const GIMMICK_ERAS: { [g in RoyaleGimmick]: readonly RoyaleEra[] } = {
	mega: [6, 7],
	z: [7],
	dynamax: [8],
	tera: [9],
};
const MIN_RULES: { [g in RoyaleGimmick]: [id: string, name: string] } = {
	mega: ['royaleminmega', 'Royale Min Mega'],
	z: ['royaleminz', 'Royale Min Z'],
	dynamax: ['royalemindynamax', 'Royale Min Dynamax'],
	tera: ['royalemintera', 'Royale Min Tera'],
};
const ERA_GENERATORS: { [e in RoyaleEra]: new (format: Format, prng: PRNG) => RandomTeams } = {
	5: RandomGen5Teams,
	6: RandomGen6Teams,
	7: RandomGen7Teams,
	8: RandomGen8Teams,
	9: RandomTeams,
};
const TEAM_SIZE = 6;

/** One era's random-battle pool, filtered by the enabled gimmicks. */
interface EraPool {
	era: RoyaleEra;
	/** Number of set entries (sets.json keys) after filtering; used by 'species' era weights. */
	size: number;
	/** royale-dex base species -> sets.json keys */
	byBase: { [base: string]: string[] };
	/** Base species list, weighted by forme count like RandomTeams#getPokemonPool. */
	baseList: string[];
	/** Base species that can satisfy each gimmick minimum. */
	gimmickBases: { [g in RoyaleGimmick]: string[] };
	megas: Set<string>;
	stoneMegas: Set<string>;
	zKeys: Set<string>;
	dynamaxKeys: Set<string>;
	roles: { [key: string]: Set<string> };
}

interface TeamContext {
	team: RoyaleSet[];
	bases: Set<string>;
	typeCount: { [type: string]: number };
	teamDetails: RandomTeamsTypes.TeamDetails;
	count: { [g in RoyaleGimmick]: number };
}

export interface RoyaleConversionStats {
	sets: number;
	droppedMoves: { [id: string]: number };
	droppedItems: { [id: string]: number };
	replacedAbilities: { [id: string]: number };
	failedSets: number;
}

function parseSlashList(value: string | undefined) {
	return (value || '').split('/').map(v => v.trim().toLowerCase()).filter(Boolean);
}

export class RandomRoyaleTeams extends RandomTeams {
	readonly eras: RoyaleEra[];
	readonly eraWeights: 'equal' | 'species';
	readonly gimmicks: Set<RoyaleGimmick>;
	readonly minimums: { [g in RoyaleGimmick]: number };
	readonly uniqueSpecies: boolean;
	/** Base species already used by earlier teams of this battle (only with Royale Unique Species). */
	readonly usedSpecies = new Set<string>();
	readonly royaleStats: RoyaleConversionStats = {
		sets: 0, droppedMoves: {}, droppedItems: {}, replacedAbilities: {}, failedSets: 0,
	};
	private readonly eraGenerators = new Map<RoyaleEra, RandomTeams>();
	private readonly eraPools = new Map<RoyaleEra, EraPool>();

	constructor(format: Format | string, prng: PRNG | PRNGSeed | null) {
		super(format, prng);
		const ruleTable = Dex.formats.getRuleTable(this.format);

		const eraValue = ruleTable.valueRules.get('royaleeras') || ROYALE_ERAS.join('/');
		const eras = [...new Set(parseSlashList(eraValue).map(Number))].sort((a, b) => a - b);
		if (!eras.length || eras.some(e => !(ROYALE_ERAS as readonly number[]).includes(e))) {
			throw new Error(`Royale Eras must be a /-separated subset of ${ROYALE_ERAS.join('/')} (got "${eraValue}").`);
		}
		this.eras = eras as RoyaleEra[];

		const weights = (ruleTable.valueRules.get('royaleeraweights') || 'equal').toLowerCase();
		if (weights !== 'equal' && weights !== 'species') {
			throw new Error(`Royale Era Weights must be "equal" or "species" (got "${weights}").`);
		}
		this.eraWeights = weights;

		const gimmickValue = ruleTable.valueRules.get('royalegimmicks');
		const gimmicks = gimmickValue === undefined ? [...ROYALE_GIMMICKS] : parseSlashList(gimmickValue);
		this.gimmicks = new Set(gimmicks.filter(g => g !== 'none') as RoyaleGimmick[]);
		for (const g of this.gimmicks) {
			if (!ROYALE_GIMMICKS.includes(g)) throw new Error(`Unknown Royale gimmick "${g}".`);
		}

		this.minimums = { mega: 0, z: 0, dynamax: 0, tera: 0 };
		let total = 0;
		for (const g of ROYALE_GIMMICKS) {
			const [ruleid, name] = MIN_RULES[g];
			const value = ruleTable.valueRules.get(ruleid);
			const n = value ? parseInt(value) : 0;
			if (isNaN(n) || n < 0 || n > TEAM_SIZE) {
				throw new Error(`${name} must be between 0 and ${TEAM_SIZE} (got "${value || 0}").`);
			}
			if (n > 0) {
				if (!this.gimmicks.has(g)) {
					throw new Error(`${name} = ${n} needs "${g}" in Royale Gimmicks.`);
				}
				if (!GIMMICK_ERAS[g].some(e => this.eras.includes(e))) {
					throw new Error(
						`${name} = ${n} needs era ${GIMMICK_ERAS[g].join(' or ')} in Royale Eras ` +
						`(selected: ${this.eras.join('/')}).`
					);
				}
			}
			this.minimums[g] = n;
			total += n;
		}
		if (total > TEAM_SIZE) {
			throw new Error(`The Royale Min rules add up to ${total}, but teams only have ${TEAM_SIZE} Pokémon.`);
		}
		this.uniqueSpecies = ruleTable.has('royaleuniquespecies');
	}

	override setSeed(prng?: PRNG | PRNGSeed) {
		super.setSeed(prng);
		for (const generator of this.eraGenerators.values()) generator.prng = this.prng;
	}

	/** Max members per team with this gimmick: 1, or more if a minimum demands it; 0 if disabled. */
	gimmickCap(g: 'mega' | 'z') {
		return this.gimmicks.has(g) ? Math.max(1, this.minimums[g]) : 0;
	}

	getEraGenerator(era: RoyaleEra): RandomTeams {
		let generator = this.eraGenerators.get(era);
		if (!generator) {
			generator = new ERA_GENERATORS[era](Dex.formats.get(`gen${era}randombattle`), this.prng);
			// share one PRNG so a team is fully determined by the royale seed
			generator.prng = this.prng;
			this.eraGenerators.set(era, generator);
		}
		return generator;
	}

	getEraPool(era: RoyaleEra): EraPool {
		const cached = this.eraPools.get(era);
		if (cached) return cached;
		const generator = this.getEraGenerator(era);
		const pool: EraPool = {
			era, size: 0, byBase: {}, baseList: [],
			gimmickBases: { mega: [], z: [], dynamax: [], tera: [] },
			megas: new Set(), stoneMegas: new Set(), zKeys: new Set(), dynamaxKeys: new Set(), roles: {},
		};
		for (const key of Object.keys(generator.randomSets)) {
			const eraSpecies = generator.dex.species.get(key);
			const species = this.dex.species.get(key);
			if (!eraSpecies.exists || !species.exists) continue;
			const isMega = (era === 6 || era === 7) && eraSpecies.isMega;
			if (isMega && !this.gimmicks.has('mega')) continue;
			if (era === 8 && eraSpecies.name.endsWith('-Gmax') && !this.gimmicks.has('dynamax')) continue;

			const roles = new Set(generator.randomSets[key].sets.map(set => set.role as string));
			pool.roles[key] = roles;
			const base = species.baseSpecies;
			(pool.byBase[base] ||= []).push(key);
			pool.size++;
			if (isMega) {
				pool.megas.add(key);
				if (eraSpecies.requiredItems?.length) pool.stoneMegas.add(key);
			}
			if (era === 7 && roles.has('Z-Move user')) pool.zKeys.add(key);
			if (era === 8 && !species.cannotDynamax && !eraSpecies.cannotDynamax) pool.dynamaxKeys.add(key);
		}
		for (const [base, keys] of Object.entries(pool.byBase)) {
			const weight = Math.min(Math.ceil(keys.length / 3), 3);
			for (let i = 0; i < weight; i++) pool.baseList.push(base);
			if (keys.some(k => pool.stoneMegas.has(k))) pool.gimmickBases.mega.push(base);
			if (keys.some(k => pool.zKeys.has(k))) pool.gimmickBases.z.push(base);
			if (keys.some(k => pool.dynamaxKeys.has(k))) pool.gimmickBases.dynamax.push(base);
			if (era === 9) pool.gimmickBases.tera.push(base);
		}
		this.eraPools.set(era, pool);
		return pool;
	}

	/** Picks an era from `candidates` according to Royale Era Weights. */
	pickEra(candidates: readonly RoyaleEra[]): RoyaleEra {
		if (candidates.length === 1 || this.eraWeights === 'equal') return this.sample(candidates);
		const sizes = candidates.map(era => this.getEraPool(era).size);
		let roll = this.random(sizes.reduce((a, b) => a + b, 0));
		for (const [i, size] of sizes.entries()) {
			if (roll < size) return candidates[i];
			roll -= size;
		}
		return candidates[candidates.length - 1];
	}

	/**
	 * Tries to add one Pokémon from `era` to the team. `mode` forces a gimmick user (for the
	 * Royale Min rules); 'any' is a normal pick. Returns false if this attempt was rejected.
	 */
	tryAddFromEra(era: RoyaleEra, mode: RoyaleGimmick | 'any', ctx: TeamContext, restrictTypes: boolean): boolean {
		const pool = this.getEraPool(era);
		const generator = this.getEraGenerator(era);
		const bases = mode === 'any' ? pool.baseList : pool.gimmickBases[mode];
		if (!bases.length) return false;
		const base = this.sample(bases);
		if (ctx.bases.has(base) || this.usedSpecies.has(base)) return false;

		const zAllowed = mode === 'z' || (mode === 'any' && ctx.count.z < this.gimmickCap('z'));
		const megaAllowed = mode === 'mega' || (mode === 'any' && ctx.count.mega < this.gimmickCap('mega'));
		const details: RandomTeamsTypes.TeamDetails = { ...ctx.teamDetails };
		if (zAllowed) delete details.zMove; else details.zMove = 1;
		if (!this.gimmicks.has('dynamax')) details.dynamaxUser = 1;
		if (!this.gimmicks.has('tera')) details.teraBlast = 1;
		const excludedRoles: string[] = [];
		if (details.zMove) excludedRoles.push('Z-Move user');
		if (details.dynamaxUser) excludedRoles.push('Dynamax User');
		if (details.teraBlast) excludedRoles.push('Tera Blast user');

		let formes = pool.byBase[base].filter(key => [...pool.roles[key]].some(r => !excludedRoles.includes(r)));
		if (mode === 'mega') {
			formes = formes.filter(key => pool.stoneMegas.has(key));
		} else if (mode === 'z') {
			formes = formes.filter(key => pool.zKeys.has(key));
		} else if (mode === 'dynamax') {
			formes = formes.filter(key => pool.dynamaxKeys.has(key));
		} else if (!megaAllowed) {
			formes = formes.filter(key => !pool.megas.has(key));
		} else if (formes.some(key => pool.megas.has(key))) {
			// like the gen 6/7 generators: if the base species has a Mega, prefer it
			formes = formes.filter(key => pool.megas.has(key));
		}
		if (era === 9 && ctx.teamDetails.teraBlast) {
			formes = formes.filter(key => !['ogerpon', 'ogerponhearthflame', 'terapagos'].includes(key));
		}
		if (!formes.length) return false;

		const key = this.sample(formes);
		const eraSpecies = generator.dex.species.get(key);
		if (restrictTypes && eraSpecies.types.some(type => (ctx.typeCount[type] || 0) >= 2)) return false;

		let set: RandomTeamsTypes.RandomSet | undefined;
		// a Z-Move user set is one of several sets, so retry a few times when it is required
		for (let attempt = 0; attempt < (mode === 'z' ? 12 : 1); attempt++) {
			try {
				set = generator.randomSet(eraSpecies, details, false);
			} catch {
				this.royaleStats.failedSets++;
				return false;
			}
			if (mode !== 'z' || generator.dex.items.get(set.item).zMove) break;
			set = undefined;
		}
		if (!set) return false;

		const royaleSet = this.convertSet(set, era);
		const item = this.dex.items.get(royaleSet.item);
		const isMega = pool.megas.has(key);
		const isZ = era === 7 && !!item.zMove;
		if (isZ && !zAllowed) return false;
		if (isMega && !megaAllowed) return false;

		ctx.team.push(royaleSet);
		ctx.bases.add(base);
		for (const type of eraSpecies.types) ctx.typeCount[type] = (ctx.typeCount[type] || 0) + 1;
		if (isMega) ctx.count.mega++;
		if (isZ) ctx.count.z++;
		if (pool.dynamaxKeys.has(key)) ctx.count.dynamax++;
		if (era === 9) ctx.count.tera++;
		this.updateTeamDetails(ctx.teamDetails, set, key, item);
		return true;
	}

	/** Team-wide flags read by the era generators (union of the gen 7/8/9 bookkeeping). */
	updateTeamDetails(details: RandomTeamsTypes.TeamDetails, set: RandomTeamsTypes.RandomSet, key: string, item: Item) {
		const moves = set.moves;
		const has = (...ids: string[]) => ids.some(id => moves.includes(id));
		if (item.zMove) details.zMove = 1;
		if (set.role === 'Dynamax User') details.dynamaxUser = 1;
		if (set.role === 'Tera Blast user' || ['ogerpon', 'ogerponhearthflame', 'terapagos'].includes(key)) {
			details.teraBlast = 1;
		}
		if (has('raindance') || (set.ability === 'Drizzle' && !item.isPrimalOrb)) details.rain = 1;
		if (has('sunnyday') || (['Drought', 'Orichalcum Pulse'].includes(set.ability) && !item.isPrimalOrb)) details.sun = 1;
		if (set.ability === 'Sand Stream') details.sand = 1;
		if (set.ability === 'Snow Warning' || has('hail')) details.hail = 1;
		if (set.ability === 'Snow Warning' || has('snowscape', 'chillyreception')) details.snow = 1;
		if (has('healbell', 'aromatherapy')) details.statusCure = 1;
		if (has('spikes', 'ceaselessedge')) details.spikes = (details.spikes || 0) + 1;
		if (has('toxicspikes') || set.ability === 'Toxic Debris') details.toxicSpikes = 1;
		if (has('stealthrock', 'stoneaxe')) details.stealthRock = 1;
		if (has('stickyweb')) details.stickyWeb = 1;
		if (has('defog')) details.defog = 1;
		if (has('rapidspin', 'mortalspin')) details.rapidSpin = 1;
		if (has('auroraveil') || (has('reflect') && has('lightscreen'))) details.screens = 1;
		if (set.ability === 'Illusion') details.illusion = 1;
	}

	/** Converts an era set to names that exist in the gen 9 royale dex; keeps the era's level. */
	convertSet(set: RandomTeamsTypes.RandomSet, era: RoyaleEra): RoyaleSet {
		const stats = this.royaleStats;
		stats.sets++;
		const species = this.dex.species.get(set.species);
		if (!species.exists) throw new Error(`Random Royale: era ${era} species "${set.species}" is not in the royale dex.`);

		const moves: string[] = [];
		for (const moveid of set.moves) {
			const move = this.dex.moves.get(moveid);
			if (move.exists) {
				if (!moves.includes(move.id)) moves.push(move.id);
			} else {
				stats.droppedMoves[moveid] = (stats.droppedMoves[moveid] || 0) + 1;
			}
		}
		if (!moves.length) moves.push('tackle');

		let item = '';
		if (set.item) {
			const itemData = this.dex.items.get(set.item);
			if (itemData.exists) {
				item = itemData.name;
			} else {
				stats.droppedItems[set.item] = (stats.droppedItems[set.item] || 0) + 1;
			}
		}

		let ability = this.dex.abilities.get(set.ability).name;
		if (!this.dex.abilities.get(set.ability).exists) {
			stats.replacedAbilities[set.ability] = (stats.replacedAbilities[set.ability] || 0) + 1;
			ability = species.abilities[0];
		}

		const royaleSet: RoyaleSet = {
			...set,
			name: species.baseSpecies,
			species: species.name,
			moves,
			item,
			ability,
			royaleEra: era,
		};
		if (era !== 8 || !this.gimmicks.has('dynamax')) delete royaleSet.gigantamax;
		if (era !== 9) delete royaleSet.teraType;
		return royaleSet;
	}

	override randomTeam(): RoyaleSet[] {
		this.enforceNoDirectCustomBanlistChanges();
		const seed = this.prng.getSeed();
		const ctx: TeamContext = {
			team: [], bases: new Set(), typeCount: {}, teamDetails: {}, count: { mega: 0, z: 0, dynamax: 0, tera: 0 },
		};

		// 1. Royale Min rules: gimmick users first, from the selected eras that can bring them
		for (const g of ROYALE_GIMMICKS) {
			const candidates = GIMMICK_ERAS[g].filter(e => this.eras.includes(e));
			let tries = 0;
			while (ctx.count[g] < this.minimums[g]) {
				if (++tries > 500) {
					throw new Error(`Random Royale could not satisfy ${MIN_RULES[g][1]} = ${this.minimums[g]} (seed=${seed}).`);
				}
				this.tryAddFromEra(this.pickEra(candidates), g, ctx, tries < 100);
			}
		}

		// 2. Fill the rest: each slot picks an era by Royale Era Weights, then a Pokémon of that era
		let tries = 0;
		while (ctx.team.length < TEAM_SIZE) {
			if (++tries > 2000) {
				throw new Error(`Could not build a random team for ${this.format.name} (seed=${seed}).`);
			}
			this.tryAddFromEra(this.pickEra(this.eras), 'any', ctx, tries < 300);
		}

		const team = ctx.team;
		this.prng.shuffle(team);
		// Illusion shouldn't be on the last slot
		const last = team.length - 1;
		if (team[last].ability === 'Illusion') [team[0], team[last]] = [team[last], team[0]];

		if (this.uniqueSpecies) {
			for (const base of ctx.bases) this.usedSpecies.add(base);
		}
		return team;
	}
}

export default RandomRoyaleTeams;
