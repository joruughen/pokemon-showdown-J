'use strict';

// Royale: tests for the Random Royale mod (era gimmicks, Dynamax in gen 9, Era Traits and the anti-gang rules).
// Contract: docs/royale/CONTRACT.md. Battles are 4-player free-for-alls with explicit teams (royaleEra in each set).

const assert = require('./../../assert');
const common = require('./../../common');

const FORMAT = 'gen9randomroyale';

let battle;

/** Creates a Royale battle. `rules` is an optional custom-rule string, e.g. '!Royale Harass Mod'. */
function createRoyale(teams, rules = '') {
	// the format has 8 slots: set it to the number of teams
	const all = [teams.length !== 8 ? `!!Player Count = ${teams.length}` : '', rules].filter(Boolean).join(',');
	return common.createBattle({ formatid: all ? `${FORMAT}@@@${all}` : FORMAT }, teams);
}

/** Splashing filler Pokemon for slots that should just sit there. */
function filler(era = 9, species = 'Wynaut') {
	return [{ species, moves: ['splash'], royaleEra: era }];
}

/** Makes every side choose; missing choices default to 'auto'. */
function go(battle, ...choices) {
	while (choices.length < battle.sides.length) choices.push('auto');
	battle.makeChoices(...choices);
}

/** Choice string for `move` from side index `from` aimed at side index `to` (uses the engine's own target numbering). */
function aim(battle, from, to, move, event = '') {
	const loc = battle.sides[from].active[0].getLocOf(battle.sides[to].active[0]);
	return `move ${move} ${loc > 0 ? '+' : ''}${loc}${event ? ' ' + event : ''}`;
}

/** Records every direct move damage as { from, to, damage } (side ids). */
function trackMoveDamage(battle) {
	const records = [];
	battle.onEvent('Damage', battle.format, (damage, target, source, effect) => {
		if (source && effect && effect.effectType === 'Move') {
			records.push({ from: source.side.id, to: target.side.id, damage });
		}
	});
	return records;
}

function activeRequest(battle, sideIndex) {
	return battle.sides[sideIndex].activeRequest.active[0];
}

/** Names of the gimmick flags offered to a side's active Pokemon this turn. */
function gimmickFlags(battle, sideIndex) {
	const req = activeRequest(battle, sideIndex);
	return ['canMegaEvo', 'canUltraBurst', 'canZMove', 'canDynamax', 'canTerastallize'].filter(flag => req[flag]);
}

function messages(battle, pattern) {
	return battle.log.filter(line => line.startsWith('|-message|') && pattern.test(line));
}

describe('Royale: gimmicks by era', () => {
	afterEach(() => {
		battle.destroy();
	});

	it('should only offer the gimmick that matches the era of each Pokemon', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 6 }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 7 }],
			[{ species: 'Snorlax', moves: ['bodyslam'], royaleEra: 8 }],
			[{ species: 'Clefairy', moves: ['splash'], teraType: 'Fire', royaleEra: 9 }],
		]);
		assert.deepEqual(gimmickFlags(battle, 0), ['canMegaEvo']);
		assert.deepEqual(gimmickFlags(battle, 1), ['canZMove']);
		assert.deepEqual(gimmickFlags(battle, 2), ['canDynamax']);
		assert.deepEqual(gimmickFlags(battle, 3), ['canTerastallize']);
	});

	it('should treat a Pokemon without royaleEra as era 9', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'] }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'] }],
			[{ species: 'Snorlax', moves: ['bodyslam'] }],
			[{ species: 'Clefairy', moves: ['splash'], teraType: 'Fire' }],
		]);
		assert.deepEqual(gimmickFlags(battle, 0), ['canTerastallize']);
		assert.deepEqual(gimmickFlags(battle, 1), []);
		assert.deepEqual(gimmickFlags(battle, 2), ['canTerastallize']);
		assert.deepEqual(gimmickFlags(battle, 3), ['canTerastallize']);
	});

	it('should allow Mega Evolution, Z-Moves and Ultra Burst in era 7', () => {
		battle = createRoyale([
			[{ species: 'Venusaur', item: 'venusaurite', moves: ['gigadrain'], royaleEra: 7 }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 7 }],
			[{ species: 'Necrozma-Dusk-Mane', item: 'ultranecroziumz', moves: ['sunsteelstrike'], royaleEra: 7 }],
			[{ species: 'Necrozma-Dusk-Mane', item: 'ultranecroziumz', moves: ['sunsteelstrike'], royaleEra: 6 }],
		]);
		assert.deepEqual(gimmickFlags(battle, 0), ['canMegaEvo']);
		assert.deepEqual(gimmickFlags(battle, 1), ['canZMove']);
		assert.deepEqual(gimmickFlags(battle, 2), ['canUltraBurst']); // its Z-Move only exists after the burst
		assert.deepEqual(gimmickFlags(battle, 3), []); // era 6 only has Mega Evolution
	});

	it('should not offer any gimmick to era 5 Pokemon, whatever they carry', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 5 }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 5 }],
			[{ species: 'Snorlax', moves: ['bodyslam'], teraType: 'Fire', royaleEra: 5 }],
			filler(5),
		]);
		for (let i = 0; i < 4; i++) assert.deepEqual(gimmickFlags(battle, i), []);
	});

	it('should not offer a gimmick of another era, even when the Pokemon carries the item', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 8 }], // Mega stone in era 8
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 6 }], // Z-Crystal in era 6
			[{ species: 'Snorlax', moves: ['bodyslam'], teraType: 'Fire', royaleEra: 7 }], // Tera / Dynamax in era 7
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 9 }], // Mega stone in era 9
		]);
		assert.deepEqual(gimmickFlags(battle, 0), ['canDynamax']);
		assert.deepEqual(gimmickFlags(battle, 1), []);
		assert.deepEqual(gimmickFlags(battle, 2), []);
		assert.deepEqual(gimmickFlags(battle, 3), ['canTerastallize']);
	});

	it('should reject choosing a gimmick that does not match the era', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], teraType: 'Fire', royaleEra: 6 }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], teraType: 'Fire', royaleEra: 6 }],
			[{ species: 'Snorlax', moves: ['bodyslam'], teraType: 'Fire', royaleEra: 8 }],
			[{ species: 'Snorlax', moves: ['bodyslam'], teraType: 'Fire', royaleEra: 9 }],
		]);
		assert.throws(() => go(battle, 'move flamethrower terastallize'));
		assert.throws(() => go(battle, 'auto', 'move tackle zmove'));
		assert.throws(() => go(battle, 'auto', 'auto', 'move bodyslam terastallize'));
		assert.throws(() => go(battle, 'auto', 'auto', 'auto', 'move bodyslam dynamax'));
		assert.throws(() => go(battle, 'auto', 'move tackle mega'));
		go(battle, 'move flamethrower mega', 'auto', 'move bodyslam dynamax', 'move bodyslam terastallize');
		assert.species(battle.p1.active[0], 'Charizard-Mega-X');
		assert(battle.p3.active[0].volatiles['dynamax']);
		assert.equal(battle.p4.active[0].terastallized, 'Fire');
	});

	describe('Royale Gimmicks', () => {
		const teams = () => [
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 6 }],
			[{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 7 }],
			[{ species: 'Snorlax', moves: ['bodyslam'], royaleEra: 8 }],
			[{ species: 'Clefairy', moves: ['splash'], teraType: 'Fire', royaleEra: 9 }],
		];

		it('should only allow the listed gimmicks', () => {
			battle = createRoyale(teams(), '!!Royale Gimmicks = mega/tera');
			assert.deepEqual(gimmickFlags(battle, 0), ['canMegaEvo']);
			assert.deepEqual(gimmickFlags(battle, 1), []);
			assert.deepEqual(gimmickFlags(battle, 2), []);
			assert.deepEqual(gimmickFlags(battle, 3), ['canTerastallize']);
		});

		it('should allow Z-Moves and Dynamax when listed', () => {
			battle = createRoyale(teams(), '!!Royale Gimmicks = z/dynamax');
			assert.deepEqual(gimmickFlags(battle, 0), []);
			assert.deepEqual(gimmickFlags(battle, 1), ['canZMove']);
			assert.deepEqual(gimmickFlags(battle, 2), ['canDynamax']);
			assert.deepEqual(gimmickFlags(battle, 3), []);
		});

		it('should allow no gimmick at all with "none"', () => {
			battle = createRoyale(teams(), '!!Royale Gimmicks = none');
			for (let i = 0; i < 4; i++) assert.deepEqual(gimmickFlags(battle, i), []);
		});

		it('should allow every gimmick of the Pokemon\'s era when the rule is removed with !', () => {
			battle = createRoyale(teams(), '!Royale Gimmicks');
			assert.deepEqual(gimmickFlags(battle, 0), ['canMegaEvo']);
			assert.deepEqual(gimmickFlags(battle, 1), ['canZMove']);
			assert.deepEqual(gimmickFlags(battle, 2), ['canDynamax']);
			assert.deepEqual(gimmickFlags(battle, 3), ['canTerastallize']);
		});
	});
});

describe('Royale: Dynamax and other gimmicks in a gen 9 mod', () => {
	afterEach(() => {
		battle.destroy();
	});

	it('should start every side with Dynamax available', () => {
		battle = createRoyale([filler(8), filler(8), filler(8), filler(8)]);
		assert.deepEqual(battle.sides.map(side => side.dynamaxUsed), [false, false, false, false]);
		assert.deepEqual(battle.sides.map(side => side.canDynamaxNow()), [true, true, true, true]);
	});

	it('should let era 8 Pokemon Dynamax and use Max Moves', () => {
		battle = createRoyale([
			filler(9),
			[{ species: 'Aggron', ability: 'rockhead', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['bodyslam', 'protect'], royaleEra: 8 }],
			filler(9),
		]);
		const snorlax = battle.p3.active[0];
		const aggron = battle.p2.active[0];
		const baseMaxHP = snorlax.maxhp;
		const maxMoves = activeRequest(battle, 2).maxMoves.maxMoves;
		assert.deepEqual(maxMoves.map(m => m.move), ['maxstrike', 'maxguard']);
		assert.equal(activeRequest(battle, 2).maxMoves.gigantamax, undefined);

		go(battle, 'auto', 'auto', aim(battle, 2, 1, 'bodyslam', 'dynamax'));
		assert(snorlax.volatiles['dynamax'], 'Snorlax should be Dynamaxed');
		assert.equal(snorlax.maxhp, baseMaxHP * 2);
		assert(battle.log.some(line => /^\|move\|p3\w: Snorlax\|Max Strike\|/.test(line)), 'Max Strike should have been used');
		assert.statStage(aggron, 'spe', -1); // Max Strike effect
		assert.false.fullHP(aggron);
		assert(battle.p3.dynamaxUsed);
		assert.false(battle.p3.canDynamaxNow());

		// lasts 3 turns, including the one in which it was used
		go(battle);
		assert(snorlax.volatiles['dynamax']);
		go(battle);
		assert.false(snorlax.volatiles['dynamax']);
		assert.equal(snorlax.maxhp, baseMaxHP);
	});

	it('should use the G-Max move of a Gigantamax set', () => {
		battle = createRoyale([
			filler(9),
			[{ species: 'Aggron', ability: 'rockhead', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['bodyslam', 'protect'], gigantamax: true, royaleEra: 8 }],
			filler(9),
		]);
		const maxRequest = activeRequest(battle, 2).maxMoves;
		assert.equal(maxRequest.gigantamax, 'G-Max Replenish');
		assert.equal(maxRequest.maxMoves[0].move, 'gmaxreplenish');

		go(battle, 'auto', 'auto', aim(battle, 2, 1, 'bodyslam', 'dynamax'));
		assert(battle.log.some(line => /^\|-start\|p3\w: Snorlax\|Dynamax\|Gmax$/.test(line)));
		assert(battle.log.some(line => /^\|move\|p3\w: Snorlax\|G-Max Replenish\|/.test(line)));
		assert.false.fullHP(battle.p2.active[0]);
	});

	it('should allow Dynamax only once per side', () => {
		battle = createRoyale([
			filler(9), filler(9),
			[
				{ species: 'Snorlax', moves: ['bodyslam'], royaleEra: 8 },
				{ species: 'Blissey', moves: ['softboiled'], royaleEra: 8 },
			],
			filler(9),
		]);
		go(battle, 'auto', 'auto', 'move bodyslam dynamax');
		assert.false(gimmickFlags(battle, 2).includes('canDynamax'));
		go(battle, 'auto', 'auto', 'switch 2');
		assert.equal(battle.p3.active[0].name, 'Blissey');
		assert.false(gimmickFlags(battle, 2).includes('canDynamax'), 'the second Pokemon should not be able to Dynamax');
		assert.throws(() => go(battle, 'auto', 'auto', 'move softboiled dynamax'));
	});

	it('should keep the Dynamax of one side from affecting the others', () => {
		battle = createRoyale([filler(8), filler(8), filler(8), filler(8)]);
		go(battle, 'move splash dynamax');
		assert.deepEqual(battle.sides.map(side => side.dynamaxUsed), [true, false, false, false]);
		assert.deepEqual(gimmickFlags(battle, 1), ['canDynamax']);
	});

	it('should let a Z-crystal user use a Z-Move once per side', () => {
		battle = createRoyale([
			[
				{ species: 'Kecleon', item: 'normaliumz', moves: ['tackle'], royaleEra: 7 },
				{ species: 'Snorlax', item: 'normaliumz', moves: ['tackle'], royaleEra: 7 },
			],
			filler(9), filler(9), filler(9),
		]);
		go(battle, aim(battle, 0, 1, 'tackle', 'zmove'));
		assert(battle.log.some(line => /^\|move\|p1\w: Kecleon\|Breakneck Blitz\|/.test(line)), 'Breakneck Blitz expected');
		assert.false.fullHP(battle.p2.active[0]);
		assert(battle.p1.zMoveUsed);
		assert.deepEqual(gimmickFlags(battle, 0), []);
		go(battle, 'switch 2');
		assert.deepEqual(gimmickFlags(battle, 0), []);
		assert.throws(() => go(battle, 'move tackle zmove'));
	});

	it('should let a Mega Stone holder Mega Evolve once per side', () => {
		battle = createRoyale([
			[
				{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 6 },
				{ species: 'Venusaur', item: 'venusaurite', moves: ['gigadrain'], royaleEra: 6 },
			],
			filler(9), filler(9), filler(9),
		]);
		go(battle, 'move flamethrower mega');
		assert.species(battle.p1.active[0], 'Charizard-Mega-X');
		assert.equal(battle.p1.active[0].getTypes().join('/'), 'Fire/Dragon');
		go(battle, 'switch 2');
		assert.species(battle.p1.active[0], 'Venusaur');
		assert.deepEqual(gimmickFlags(battle, 0), []);
	});

	it('should let a Tera Pokemon Terastallize once per side', () => {
		battle = createRoyale([
			[
				{ species: 'Clefairy', moves: ['splash'], teraType: 'Fire', royaleEra: 9 },
				{ species: 'Snorlax', moves: ['splash'], teraType: 'Water', royaleEra: 9 },
			],
			filler(9), filler(9), filler(9),
		]);
		go(battle, 'move splash terastallize');
		assert.equal(battle.p1.active[0].terastallized, 'Fire');
		go(battle, 'switch 2');
		assert.deepEqual(gimmickFlags(battle, 0), []);
		assert.throws(() => go(battle, 'move splash terastallize'));
	});

	it('should not let a Pokemon use both Tera and Dynamax', () => {
		// A Pokemon that has Terastallized can never Dynamax...
		battle = createRoyale([
			[{ species: 'Snorlax', moves: ['splash'], teraType: 'Normal', royaleEra: 8 }],
			filler(9), filler(9), filler(9),
		]);
		const snorlax = battle.p1.active[0];
		assert(snorlax.getDynamaxRequest());
		snorlax.terastallized = 'Normal'; // as if it had Terastallized
		assert.equal(snorlax.getDynamaxRequest(), undefined);
		battle.destroy();

		// ...and a Pokemon that has Dynamaxed can never Terastallize. The era is changed behind the engine's back
		// to simulate a Pokemon that could do both.
		battle = createRoyale([
			[{ species: 'Snorlax', moves: ['splash'], teraType: 'Normal', royaleEra: 9 }],
			[{ species: 'Blissey', moves: ['splash'], teraType: 'Normal', royaleEra: 9 }],
			filler(9), filler(9),
		]);
		const dynamaxer = battle.p1.active[0];
		const control = battle.p2.active[0];
		assert.equal(dynamaxer.canTerastallize, 'Normal');
		dynamaxer.set.royaleEra = 8;
		control.set.royaleEra = 8;
		battle.makeRequest('move'); // so that Dynamax is offered with the new era
		assert.deepEqual(gimmickFlags(battle, 0), ['canDynamax', 'canTerastallize']); // both, as it was built for era 9
		go(battle, 'move splash dynamax');
		assert(dynamaxer.volatiles['dynamax']);
		assert.equal(dynamaxer.canTerastallize, null);
		dynamaxer.set.royaleEra = 9;
		control.set.royaleEra = 9;
		assert.equal(battle.actions.canTerastallize(dynamaxer), null);
		assert.equal(battle.actions.canTerastallize(control), 'Normal');
	});
});

describe('Royale: era traits', () => {
	afterEach(() => {
		battle.destroy();
	});

	it('should give era 5 Pokemon their pre-Fairy types', () => {
		battle = createRoyale([
			[{ species: 'Clefairy', moves: ['splash'], royaleEra: 5 }],
			[{ species: 'Clefairy', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Gardevoir', moves: ['splash'], royaleEra: 5 }],
			[{ species: 'Gardevoir', moves: ['splash'], royaleEra: 8 }],
		]);
		assert.equal(battle.p1.active[0].getTypes().join('/'), 'Normal');
		assert.equal(battle.p2.active[0].getTypes().join('/'), 'Fairy');
		assert.equal(battle.p3.active[0].getTypes().join('/'), 'Psychic');
		assert.equal(battle.p4.active[0].getTypes().join('/'), 'Psychic/Fairy');
	});

	it('should use the base stats of the era', () => {
		battle = createRoyale([
			[{ species: 'Butterfree', moves: ['splash'], royaleEra: 5 }],
			[{ species: 'Butterfree', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Aegislash', moves: ['splash'], royaleEra: 7 }],
			[{ species: 'Aegislash', moves: ['splash'], royaleEra: 8 }],
		]);
		const [gen5Butterfree, gen9Butterfree, gen7Aegislash, gen8Aegislash] = battle.sides.map(side => side.active[0]);
		assert.equal(gen5Butterfree.species.baseStats.spa, 80);
		assert.equal(gen9Butterfree.species.baseStats.spa, 90);
		assert.atLeast(gen9Butterfree.storedStats.spa, gen5Butterfree.storedStats.spa + 1);
		assert.equal(gen7Aegislash.species.baseStats.def, 150);
		assert.equal(gen8Aegislash.species.baseStats.def, 140);
		assert.atLeast(gen7Aegislash.storedStats.def, gen8Aegislash.storedStats.def + 1);
	});

	it('should leave Pokemon alone when the types and stats of the era match the current ones', () => {
		battle = createRoyale([
			[{ species: 'Arcanine', moves: ['splash'], royaleEra: 5 }],
			[{ species: 'Arcanine', moves: ['splash'], royaleEra: 9 }],
			filler(9), filler(9),
		]);
		assert.deepEqual(battle.p1.active[0].storedStats, battle.p2.active[0].storedStats);
		assert.deepEqual(battle.p1.active[0].getTypes(), battle.p2.active[0].getTypes());
	});

	it('should keep the era types after switching out and in', () => {
		battle = createRoyale([
			[
				{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 },
				{ species: 'Clefairy', moves: ['splash'], royaleEra: 5 },
			],
			filler(9), filler(9), filler(9),
		]);
		go(battle, 'switch 2');
		const clefairy = battle.p1.active[0];
		assert.equal(clefairy.name, 'Clefairy');
		assert.equal(clefairy.getTypes().join('/'), 'Normal');
		go(battle, 'switch 2');
		go(battle, 'switch 2');
		assert.equal(battle.p1.active[0].getTypes().join('/'), 'Normal');
		assert.equal(battle.p1.active[0].species.baseStats.spa, 60);
	});

	it('should announce the era types of a Pokemon when it switches in', () => {
		battle = createRoyale([
			[{ species: 'Clefairy', moves: ['splash'], royaleEra: 5 }], filler(9), filler(9), filler(9),
		]);
		assert(battle.log.some(line => /^\|-start\|p1\w: Clefairy\|typechange\|Normal\|\[silent\]/.test(line)));
	});

	it('should not break forme changes such as Mega Evolution', () => {
		battle = createRoyale([
			[{ species: 'Charizard', item: 'charizarditex', moves: ['flamethrower'], royaleEra: 6 }],
			filler(9), filler(9), filler(9),
		]);
		go(battle, 'move flamethrower mega');
		const charizard = battle.p1.active[0];
		assert.species(charizard, 'Charizard-Mega-X');
		assert.equal(charizard.getTypes().join('/'), 'Fire/Dragon');
		assert.equal(charizard.species.baseStats.atk, 130);
		assert.equal(charizard.ability, 'toughclaws');
	});

	it('should do nothing when the rule is removed with !', () => {
		battle = createRoyale([
			[{ species: 'Clefairy', moves: ['splash'], royaleEra: 5 }],
			[{ species: 'Butterfree', moves: ['splash'], royaleEra: 5 }],
			filler(9), filler(9),
		], '!Royale Era Traits');
		assert.equal(battle.p1.active[0].getTypes().join('/'), 'Fairy');
		assert.equal(battle.p2.active[0].species.baseStats.spa, 90);
	});
});

describe('Royale: Harass Mod', () => {
	afterEach(() => {
		battle.destroy();
	});

	/** p1 (fast), p3 and p2 (slow) all Tackle p4 in turn 1, in that speed order. */
	const gangTeams = () => [
		[{ species: 'Jolteon', moves: ['tackle', 'growl'], royaleEra: 9 }],
		[{ species: 'Snorlax', moves: ['tackle'], royaleEra: 9 }],
		[{ species: 'Pikachu', moves: ['tackle'], royaleEra: 9 }],
		[{ species: 'Blissey', moves: ['splash'], royaleEra: 9 }],
	];

	function gangUp(rules, firstMove = 'tackle') {
		const gang = createRoyale(gangTeams(), rules);
		const records = trackMoveDamage(gang);
		const first = firstMove === 'growl' ? 'move growl' : aim(gang, 0, 3, firstMove);
		go(gang, first, aim(gang, 1, 3, 'tackle'), aim(gang, 2, 3, 'tackle'));
		return { gang, records: records.filter(r => r.to === 'p4') };
	}

	it('should reduce the damage of each extra attacker on the same target: 100% / 75% / 50%', () => {
		const baseline = gangUp('!Royale Harass Mod');
		const harassed = gangUp('');
		battle = harassed.gang;
		baseline.gang.destroy();

		assert.deepEqual(baseline.records.map(r => r.from), ['p1', 'p3', 'p2']);
		assert.deepEqual(harassed.records.map(r => r.from), ['p1', 'p3', 'p2']);
		const [first, second, third] = baseline.records.map(r => r.damage);
		assert.deepEqual(harassed.records.map(r => r.damage), [
			first,
			battle.modify(second, 0.75),
			battle.modify(third, 0.5),
		]);
	});

	it('should say so only once per target and turn', () => {
		const { gang } = gangUp('');
		battle = gang;
		assert.equal(messages(battle, /varios rivales/).length, 1);
	});

	it('should not count attacks that did no damage', () => {
		const baseline = gangUp('!Royale Harass Mod', 'growl');
		const harassed = gangUp('', 'growl');
		battle = harassed.gang;
		baseline.gang.destroy();
		// p1 only used Growl, so p3 is the first damaging attacker and p2 the second
		assert.deepEqual(harassed.records.map(r => r.from), ['p3', 'p2']);
		const [first, second] = baseline.records.map(r => r.damage);
		assert.deepEqual(harassed.records.map(r => r.damage), [first, battle.modify(second, 0.75)]);
	});

	it('should count each other side once, ignore the attacker\'s and the target\'s sides, and stop at 35%', () => {
		/** Damage dealt by p1 to p4 in turn 1 after pre-filling p4's list of attackers this turn. */
		function firstHit(rules, fakeAttackers) {
			const test = createRoyale(gangTeams(), rules);
			const records = trackMoveDamage(test);
			for (const side of fakeAttackers(test)) {
				test.p4.active[0].attackedBy.push({
					source: { side, isActive: true }, damage: 25, thisTurn: true, slot: '', move: 'tackle',
				});
			}
			go(test, aim(test, 0, 3, 'tackle'));
			const hit = records.find(r => r.from === 'p1' && r.to === 'p4');
			return { test, damage: hit.damage };
		}
		const baseline = firstHit('!Royale Harass Mod', () => []);
		battle = baseline.test;
		const check = (fakeAttackers, mult) => {
			const result = firstHit('', fakeAttackers);
			assert.equal(result.damage, battle.modify(baseline.damage, mult));
			result.test.destroy();
		};
		// the same other side three times counts once
		check(test => [test.p2, test.p2, test.p2], 0.75);
		// the attacker's own side and the target's own side do not count
		check(test => [test.p1, test.p4], 1);
		check(test => [test.p1, test.p2, test.p4], 0.75);
		// two other sides: 50%; three or more: 35% (needs 5+ players for real, so the extra sides are made up here)
		check(test => [test.p2, test.p3], 0.5);
		check(test => [test.p2, test.p3, { id: 'p5' }], 0.35);
		check(test => [test.p2, test.p3, { id: 'p5' }, { id: 'p6' }, { id: 'p7' }], 0.35);
	});

	it('should not reduce damage when the rule is removed with !', () => {
		const baseline = gangUp('!Royale Harass Mod');
		battle = baseline.gang;
		assert.equal(messages(battle, /varios rivales/).length, 0);
		assert.equal(baseline.records.length, 3);
	});
});

describe('Royale: Revenge Mod', () => {
	afterEach(() => {
		battle.destroy();
	});

	/**
	 * Turn 1: p1 (fast) Tackles p2 and p2 Tackles p1 back. Turn 2: p1 rests, p2 Tackles p1.
	 * Turn 3: the same. Returns p2's three hits on p1.
	 */
	function duel(rules) {
		const test = createRoyale([
			[{ species: 'Jolteon', moves: ['tackle', 'splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['tackle'], royaleEra: 9 }],
			filler(9), filler(9),
		], rules);
		const records = trackMoveDamage(test);
		go(test, aim(test, 0, 1, 'tackle'), aim(test, 1, 0, 'tackle'));
		go(test, 'move splash', aim(test, 1, 0, 'tackle'));
		go(test, 'move splash', aim(test, 1, 0, 'tackle'));
		return { test, hits: records.filter(r => r.from === 'p2' && r.to === 'p1').map(r => r.damage) };
	}

	it('should deal +25% to a side that damaged you this turn or last turn, but not before', () => {
		const baseline = duel('!Royale Revenge Mod');
		const revenge = duel('');
		battle = revenge.test;
		baseline.test.destroy();
		assert.equal(revenge.hits.length, 3);
		assert.deepEqual(revenge.hits, [
			battle.modify(baseline.hits[0], 1.25), // same turn
			battle.modify(baseline.hits[1], 1.25), // last turn
			baseline.hits[2], // two turns ago: no revenge any more
		]);
		assert.equal(messages(battle, /se venga/).length, 2);
	});

	it('should not stack when the same side damaged you this turn and last turn', () => {
		function tradeBlows(rules) {
			const test = createRoyale([
				[{ species: 'Jolteon', moves: ['tackle'], royaleEra: 9 }],
				[{ species: 'Snorlax', moves: ['tackle'], royaleEra: 9 }],
				filler(9), filler(9),
			], rules);
			const records = trackMoveDamage(test);
			for (let turn = 0; turn < 2; turn++) go(test, aim(test, 0, 1, 'tackle'), aim(test, 1, 0, 'tackle'));
			return { test, hits: records.filter(r => r.from === 'p2').map(r => r.damage) };
		}
		const baseline = tradeBlows('!Royale Revenge Mod');
		const revenge = tradeBlows('');
		battle = revenge.test;
		baseline.test.destroy();
		assert.deepEqual(revenge.hits, baseline.hits.map(damage => battle.modify(damage, 1.25)));
	});

	it('should only apply against the side that actually damaged you', () => {
		function bystander(rules) {
			const test = createRoyale([
				[{ species: 'Jolteon', moves: ['tackle'], royaleEra: 9 }],
				[{ species: 'Snorlax', moves: ['tackle'], royaleEra: 9 }],
				[{ species: 'Blissey', moves: ['splash'], royaleEra: 9 }],
				filler(9),
			], rules);
			const records = trackMoveDamage(test);
			// p1 hits p2 on both turns, and p2 hits p3, which never touched p2
			for (let turn = 0; turn < 2; turn++) go(test, aim(test, 0, 1, 'tackle'), aim(test, 1, 2, 'tackle'));
			return { test, hits: records.filter(r => r.from === 'p2').map(r => r.damage) };
		}
		const baseline = bystander('!Royale Revenge Mod');
		const revenge = bystander('');
		battle = revenge.test;
		baseline.test.destroy();
		assert.equal(revenge.hits.length, 2);
		assert.deepEqual(revenge.hits, baseline.hits);
		assert.equal(messages(battle, /se venga/).length, 0);
	});

	it('should not give revenge when the rule is removed with !', () => {
		const { test } = duel('!Royale Revenge Mod');
		battle = test;
		assert.equal(messages(battle, /se venga/).length, 0);
	});
});

describe('Royale: Bounty Mod', () => {
	afterEach(() => {
		battle.destroy();
	});

	function bounty(rules) {
		const test = createRoyale([
			[{ species: 'Snorlax', moves: ['tackle'], royaleEra: 9 }],
			[{ species: 'Wynaut', level: 1, moves: ['splash'], royaleEra: 9 }, { species: 'Wynaut', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			filler(9),
		], rules);
		const snorlax = test.p1.active[0];
		const bystander = test.p3.active[0];
		snorlax.hp = 100;
		bystander.hp = 100;
		go(test, aim(test, 0, 1, 'tackle'));
		return { test, snorlax, bystander };
	}

	it('should heal 1/4 of the max HP of the Pokemon that KOs a Pokemon of another side', () => {
		const { test, snorlax, bystander } = bounty('');
		battle = test;
		assert.fainted(battle.p2.pokemon[0]);
		assert.equal(snorlax.hp, 100 + Math.floor(snorlax.maxhp / 4));
		assert.equal(bystander.hp, 100);
		assert.equal(messages(battle, /recupera PS/).length, 1);
	});

	it('should not heal when the rule is removed with !', () => {
		const { test, snorlax } = bounty('!Royale Bounty Mod');
		battle = test;
		assert.fainted(battle.p2.pokemon[0]);
		assert.equal(snorlax.hp, 100);
		assert.equal(messages(battle, /recupera PS/).length, 0);
	});

	it('should not heal for a KO that nobody caused', () => {
		battle = createRoyale([
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Wynaut', level: 1, moves: ['splash'], royaleEra: 9 }, { species: 'Wynaut', moves: ['splash'], royaleEra: 9 }],
			filler(9), filler(9),
		], '!!Royale Storm = 1');
		battle.p1.active[0].hp = 100;
		battle.p2.active[0].hp = 1;
		go(battle);
		assert.fainted(battle.p2.pokemon[0]);
		assert.equal(battle.p1.active[0].hp, 100 - Math.floor(battle.p1.active[0].maxhp / 16));
	});
});

describe('Royale: Storm', () => {
	afterEach(() => {
		battle.destroy();
	});

	/** Plays `turns` turns restoring everyone's HP first; returns the HP lost by the first Pokemon on each turn. */
	function stormLosses(turns, rules) {
		battle = createRoyale([
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Wynaut', level: 1, moves: ['splash'], royaleEra: 9 }],
			filler(9), filler(9),
		], rules);
		const snorlax = battle.p1.active[0];
		const wynaut = battle.p2.active[0];
		const losses = [];
		const wynautLosses = [];
		for (let i = 0; i < turns; i++) {
			for (const side of battle.sides) side.active[0].hp = side.active[0].maxhp; // nobody gets knocked out
			go(battle);
			losses.push(snorlax.maxhp - snorlax.hp);
			wynautLosses.push(wynaut.maxhp - wynaut.hp);
		}
		return { snorlax, losses, wynautLosses };
	}

	it('should do nothing before turn T, then 1/16 per turn growing by 1/16 every 5 turns up to 4/16', () => {
		const { snorlax, losses, wynautLosses } = stormLosses(30, '!!Royale Storm = 3');
		const expected = [];
		for (let turn = 1; turn <= 30; turn++) {
			const n = turn < 3 ? 0 : Math.min(4, 1 + Math.floor((turn - 3) / 5));
			expected.push(Math.floor(snorlax.maxhp * n / 16));
		}
		assert.deepEqual(losses, expected);
		assert.equal(losses[1], 0); // turn 2
		assert.equal(losses[2], Math.floor(snorlax.maxhp / 16)); // turn 3
		assert.equal(losses[6], Math.floor(snorlax.maxhp * 1 / 16)); // turn 7, still 1/16
		assert.equal(losses[7], Math.floor(snorlax.maxhp * 2 / 16)); // turn 8
		assert.equal(losses[12], Math.floor(snorlax.maxhp * 3 / 16)); // turn 13
		assert.equal(losses[17], Math.floor(snorlax.maxhp * 4 / 16)); // turn 18
		assert.equal(losses[29], Math.floor(snorlax.maxhp * 4 / 16)); // never more than 4/16
		// always at least 1 HP
		assert.equal(wynautLosses[1], 0);
		assert.equal(wynautLosses[2], 1);
	});

	it('should announce the storm when it starts and each time it grows', () => {
		stormLosses(30, '!!Royale Storm = 3');
		const announced = messages(battle, /tormenta/);
		assert.equal(announced.length, 4);
		assert(announced[0].includes('1/16'));
		assert(announced[1].includes('2/16'));
		assert(announced[2].includes('3/16'));
		assert(announced[3].includes('4/16'));
	});

	it('should start at turn 20 by default', () => {
		const { losses } = stormLosses(22, '');
		assert.deepEqual(losses.slice(0, 19), new Array(19).fill(0));
		assert.atLeast(losses[19], 1);
		assert.atLeast(losses[20], 1);
	});

	it('should be off with Royale Storm = 0', () => {
		const { losses, wynautLosses } = stormLosses(30, '!!Royale Storm = 0');
		assert.deepEqual(losses, new Array(30).fill(0));
		assert.deepEqual(wynautLosses, new Array(30).fill(0));
		assert.equal(messages(battle, /tormenta/).length, 0);
	});

	it('should be off when the rule is removed with !', () => {
		const { losses } = stormLosses(25, '!Royale Storm');
		assert.deepEqual(losses, new Array(25).fill(0));
	});

	it('should hit every living active Pokemon of every side', () => {
		battle = createRoyale([
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
			[{ species: 'Snorlax', moves: ['splash'], royaleEra: 9 }],
		], '!!Royale Storm = 1');
		go(battle);
		for (const side of battle.sides) {
			assert.equal(side.active[0].maxhp - side.active[0].hp, Math.floor(side.active[0].maxhp / 16));
		}
	});
});

describe('Royale: Trainers', () => {
	afterEach(() => {
		battle.destroy();
	});

	it('should only tell the client to show the trainers (display only)', () => {
		const teams = () => [filler(9), filler(9), filler(9), filler(9)];
		battle = createRoyale(teams(), 'Royale Trainers');
		assert(battle.log.some(line => line.startsWith('|rule|Royale Trainers:')));
		battle.destroy();
		battle = createRoyale(teams());
		assert(!battle.log.some(line => line.startsWith('|rule|Royale Trainers')));
	});
});
