/**
 * Tests for the [Gen 9] Random Royale team generator (data/random-battles/royale/teams.ts).
 * Contract: docs/royale/CONTRACT.md §1–2.
 */
'use strict';

const assert = require('../assert');
const { Teams } = require('../../dist/sim/teams');
const { Battle } = require('../../dist/sim/battle');
const { TeamValidator } = require('../../dist/sim/team-validator');
const { default: Dex } = require('../../dist/sim/dex');

const BASE = 'gen9randomroyale';
const dex = Dex.forFormat(BASE);

function format(rules = []) {
	// the format already has 'Royale Eras = 5/6/7/8/9'; restating the default is a redundant rule
	rules = rules.filter(rule => rule !== '!!Royale Eras = 5/6/7/8/9');
	if (!rules.length) return Dex.formats.get(BASE);
	return Dex.formats.get(Dex.formats.validate(`${BASE}@@@${rules.join(', ')}`), true);
}

function teams(rules, rounds, test, generator) {
	const fmt = format(rules);
	generator = generator || Teams.getGenerator(fmt, [0, 0, 0, 0]);
	for (let i = 0; i < rounds; i++) {
		generator.setSeed([i, i + 1, i + 2, i + 3]);
		test(generator.getTeam(), i);
	}
	return generator;
}

function isMega(set) {
	return dex.items.get(set.item).megaStone;
}
function isZ(set) {
	return !!dex.items.get(set.item).zMove;
}
function canDynamax(set) {
	return set.royaleEra === 8 && !dex.species.get(set.species).cannotDynamax;
}

function assertValidSet(set, eras) {
	const str = JSON.stringify(set);
	assert(eras.includes(set.royaleEra), `royaleEra ${set.royaleEra} not in ${eras}: ${str}`);
	const species = dex.species.get(set.species);
	assert(species.exists, `species does not exist: ${str}`);
	assert.equal(species.name, set.species, `species name not canonical: ${str}`);
	assert(!species.isNonstandard || species.isNonstandard === 'Past', `nonstandard species: ${str}`);
	assert(set.moves.length >= 1 && set.moves.length <= 4, `bad move count: ${str}`);
	assert.equal(new Set(set.moves).size, set.moves.length, `duplicate moves: ${str}`);
	for (const moveid of set.moves) {
		const move = dex.moves.get(moveid);
		assert(move.exists, `move ${moveid} does not exist: ${str}`);
		assert(!move.isNonstandard || ['Past', 'Unobtainable'].includes(move.isNonstandard),
			`move ${moveid} is ${move.isNonstandard}: ${str}`);
	}
	if (set.item) {
		const item = dex.items.get(set.item);
		assert(item.exists, `item ${set.item} does not exist: ${str}`);
		assert.equal(item.name, set.item, `item name not canonical: ${str}`);
		assert(!item.isNonstandard || item.isNonstandard === 'Past', `item ${set.item} is ${item.isNonstandard}: ${str}`);
	}
	const ability = dex.abilities.get(set.ability);
	assert(ability.exists && !ability.isNonstandard, `bad ability: ${str}`);
	assert(Number.isInteger(set.level) && set.level >= 50 && set.level <= 100, `bad level: ${str}`);
	if (set.royaleEra === 9) assert(dex.types.get(set.teraType).exists, `era 9 set without teraType: ${str}`);
	if (set.royaleEra !== 9) assert.equal(set.teraType, undefined, `teraType outside era 9: ${str}`);
	if (set.gigantamax) assert.equal(set.royaleEra, 8, `gigantamax outside era 8: ${str}`);
	if (isMega(set)) assert([6, 7].includes(set.royaleEra), `Mega Stone outside eras 6/7: ${str}`);
	if (isZ(set)) assert.equal(set.royaleEra, 7, `Z-Crystal outside era 7: ${str}`);
}

function assertValidTeam(team, eras) {
	assert.equal(team.length, 6);
	const bases = team.map(set => dex.species.get(set.species).baseSpecies);
	assert.equal(new Set(bases).size, 6, `Species Clause violated: ${bases}`);
	for (const set of team) assertValidSet(set, eras);
}

describe('[Gen 9] Random Royale team generator', () => {
	it('is selected by Teams.getGenerator', () => {
		const generator = Teams.getGenerator(BASE, [1, 2, 3, 4]);
		assert.equal(generator.constructor.name, 'RandomRoyaleTeams');
	});

	for (const eras of [[5], [6], [7], [8], [9], [5, 9], [7, 8, 9], [5, 6, 7, 8, 9]]) {
		it(`builds 6 valid Pokémon from eras ${eras.join('/')}`, () => {
			const generator = teams([`!!Royale Eras = ${eras.join('/')}`], 40, team => assertValidTeam(team, eras));
			const stats = generator.royaleStats;
			assert.deepEqual(stats.droppedItems, {});
			assert.deepEqual(stats.replacedAbilities, {});
			assert.equal(stats.failedSets, 0);
		});
	}

	it('uses each era\'s own generator (levels and old moves survive the conversion)', () => {
		let sawHiddenPower = false;
		let sawEra5Level = false;
		teams(['!!Royale Eras = 5/6/7'], 60, team => {
			for (const set of team) {
				if (set.moves.some(m => m.startsWith('hiddenpower'))) sawHiddenPower = true;
				if (set.royaleEra === 5 && set.level !== 100) sawEra5Level = true;
			}
		});
		assert(sawHiddenPower, 'eras 5–7 should sometimes produce Hidden Power');
		assert(sawEra5Level, 'era 5 levels should be kept');
	});

	it('is deterministic for a given seed', () => {
		const a = Teams.getGenerator(BASE, [5, 6, 7, 8]).getTeam();
		const b = Teams.getGenerator(BASE, [5, 6, 7, 8]).getTeam();
		assert.deepEqual(a, b);
	});

	it('limits Mega and Z to one per team by default, and generates them', () => {
		let megas = 0, zs = 0, gmax = 0;
		teams(['!!Royale Eras = 6/7/8'], 150, team => {
			const m = team.filter(isMega).length, z = team.filter(isZ).length;
			assert(m <= 1, `more than one Mega: ${team.map(s => s.item)}`);
			assert(z <= 1, `more than one Z-Crystal: ${team.map(s => s.item)}`);
			megas += m;
			zs += z;
			gmax += team.filter(s => s.gigantamax).length;
		});
		assert(megas > 0 && zs > 0 && gmax > 0, `expected some gimmicks (mega ${megas}, z ${zs}, gmax ${gmax})`);
	});

	it('excludes Mega, Z and Gigantamax sets when those gimmicks are disabled', () => {
		teams(['!!Royale Eras = 6/7/8/9', '!!Royale Gimmicks = tera'], 100, team => {
			for (const set of team) {
				assert(!isMega(set), `Mega with mega disabled: ${JSON.stringify(set)}`);
				assert(!isZ(set), `Z with z disabled: ${JSON.stringify(set)}`);
				assert(!set.gigantamax, `Gmax with dynamax disabled: ${JSON.stringify(set)}`);
				assert.notEqual(set.role, 'Dynamax User');
				assert.notEqual(set.role, 'Z-Move user');
			}
		});
		teams(['!!Royale Eras = 6/7/9', '!!Royale Gimmicks = none'], 50, team => {
			for (const set of team) {
				assert(!isMega(set) && !isZ(set));
				assert.notEqual(set.role, 'Tera Blast user');
			}
		});
	});

	it('respects the Royale Min rules', () => {
		teams(['Royale Min Mega = 2', 'Royale Min Z = 2', 'Royale Min Dynamax = 1', 'Royale Min Tera = 1'], 60, team => {
			assertValidTeam(team, [5, 6, 7, 8, 9]);
			assert.equal(team.filter(isMega).length, 2);
			assert.equal(team.filter(isZ).length, 2);
			assert(team.filter(canDynamax).length >= 1);
			assert(team.filter(s => s.royaleEra === 9).length >= 1);
		});
		// minimums pull from eras that are selected even if weighting would not favour them
		teams(['!!Royale Eras = 5/6', 'Royale Min Mega = 3'], 30, team => {
			assert.equal(team.filter(isMega).length, 3);
			assert(team.filter(isMega).every(s => s.royaleEra === 6));
		});
		teams(['!!Royale Eras = 7', 'Royale Min Z = 6'], 20, team => {
			assert.equal(team.filter(isZ).length, 6);
		});
		teams(['!!Royale Eras = 5/8', 'Royale Min Dynamax = 6'], 20, team => {
			assert.equal(team.filter(canDynamax).length, 6);
		});
	});

	it('rejects impossible Royale Min rules at validation time', () => {
		const check = (rules, pattern) => {
			const errors = TeamValidator.get(format(rules)).validateTeam(null);
			assert(errors, `expected ${rules} to be rejected`);
			assert(pattern.test(errors.join('\n')), errors.join('\n'));
		};
		check(['!!Royale Eras = 5/9', 'Royale Min Mega = 1'], /Royale Min Mega = 1 needs era 6 or 7/);
		check(['!!Royale Eras = 8/9', 'Royale Min Z = 1'], /Royale Min Z = 1 needs era 7/);
		check(['!!Royale Eras = 9', 'Royale Min Dynamax = 2'], /Royale Min Dynamax = 2 needs era 8/);
		check(['!!Royale Eras = 5/6/7/8', 'Royale Min Tera = 1'], /Royale Min Tera = 1 needs era 9/);
		check(['Royale Min Mega = 4', 'Royale Min Z = 3'], /add up to 7/);
		assert.equal(TeamValidator.get(format(['Royale Min Mega = 1'])).validateTeam(null), null);
	});

	it('enforces Royale Unique Species across all teams of one generator instance', () => {
		for (const eras of [[5, 6, 7, 8, 9], [7], [6, 7], [8, 9]]) {
			const fmt = format([`!!Royale Eras = ${eras.join('/')}`, 'Royale Unique Species', 'Royale Min Z = 0']);
			for (let seed = 0; seed < 10; seed++) {
				const generator = Teams.getGenerator(fmt, [seed, 1, 2, 3]);
				const seen = new Set();
				for (let player = 0; player < 8; player++) {
					generator.setSeed([seed, player, 7, 9]);
					const team = generator.getTeam();
					assertValidTeam(team, eras);
					for (const set of team) {
						const base = dex.species.get(set.species).baseSpecies;
						assert(!seen.has(base), `${base} repeated across teams (eras ${eras})`);
						seen.add(base);
					}
				}
			}
		}
		// without the rule, repeats across teams are allowed (but not within a team)
		const generator = Teams.getGenerator(format(['!!Royale Eras = 7']), [1, 1, 1, 1]);
		assert.equal(generator.usedSpecies.size, 0);
		generator.getTeam();
		assert.equal(generator.usedSpecies.size, 0);
	});

	it('weights eras equally or by pool size', () => {
		const count = rules => {
			const counts = { 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
			teams(rules, 400, team => {
				for (const set of team) counts[set.royaleEra]++;
			});
			return counts;
		};
		const equal = count([]);
		for (const era of [5, 6, 7, 8, 9]) {
			const share = equal[era] / 2400;
			assert(share > 0.16 && share < 0.24, `equal weights: era ${era} share ${share}`);
		}
		const generator = Teams.getGenerator(format(['!!Royale Era Weights = species']), [1, 1, 1, 1]);
		const sizes = [5, 6, 7, 8, 9].map(era => generator.getEraPool(era).size);
		const total = sizes.reduce((a, b) => a + b);
		const species = count(['!!Royale Era Weights = species']);
		for (const [i, era] of [5, 6, 7, 8, 9].entries()) {
			const share = species[era] / 2400;
			const expected = sizes[i] / total;
			assert(Math.abs(share - expected) < 0.04, `species weights: era ${era} share ${share}, expected ${expected}`);
		}
		assert(species[7] > species[5], 'era 7 has the biggest pool and should beat era 5');
	});

	it('generates teams quickly', () => {
		const generator = Teams.getGenerator(BASE, [1, 2, 3, 4]);
		generator.getTeam(); // warm up: loads the era dexes
		const start = Date.now();
		for (let i = 0; i < 50; i++) {
			generator.setSeed([i, 3, 2, 1]);
			generator.getTeam();
		}
		const perTeam = (Date.now() - start) / 50;
		assert(perTeam < 200, `team generation took ${perTeam} ms`);
	});

	it('keeps royaleEra on pokemon.set in a battle', () => {
		const battle = new Battle({ formatid: `${BASE}@@@!!Player Count = 4`, seed: [1, 2, 3, 4] });
		for (const [i, side] of ['p1', 'p2', 'p3', 'p4'].entries()) {
			battle.setPlayer(side, { seed: [i, i, i, i + 1] });
		}
		for (const side of battle.sides) {
			assert.equal(side.pokemon.length, 6);
			for (const pokemon of side.pokemon) {
				assert([5, 6, 7, 8, 9].includes(pokemon.set.royaleEra), `${pokemon.name} lost royaleEra`);
			}
		}
		battle.destroy();
	});
});
