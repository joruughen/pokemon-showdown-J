'use strict';

// Royale: N-player (2-8) free-for-all engine tests. Contract: docs/royale/CONTRACT.md §4-§5.

const assert = require('./../../assert');
const common = require('./../../common');
const { Dex } = require('./../../../dist/sim/dex');
const { Battle, extractChannelMessages } = require('./../../../dist/sim/battle');
const BattleStreams = require('./../../../dist/sim/battle-stream');
const { Runner } = require('./../../../dist/sim/tools/runner');

let battle;

const ATTACKER = {
	species: 'Mew', ability: 'synchronize',
	moves: ['tackle', 'earthquake', 'hypervoice', 'courtchange', 'toxicspikes', 'stickyweb', 'aurasphere', 'splash'],
};
const BAG = { species: 'Blissey', ability: 'naturalcure', moves: ['splash'] };

/** Free-for-all battle with `n` players; p1 is the attacker, everyone else a punching bag. */
function createFFA(n, options = {}) {
	const teams = options.teams || [];
	for (let i = 0; i < n; i++) {
		if (!teams[i]) teams[i] = i === 0 ? [ATTACKER] : [BAG];
	}
	const customRules = [];
	if (n !== 4) customRules.push(`Player Count = ${n}`);
	if (options.closeRange) customRules.push('Royale Close Range Mod');
	return common.createBattle({ gameType: 'freeforall', customRules: customRules.join(',') || undefined }, teams);
}

/** Choices for every player: `choices[i]` for side i, `splash` (if active) otherwise. */
function choose(b, choices) {
	b.makeChoices(...b.sides.map((side, i) => {
		if (choices[i] !== undefined) return choices[i];
		return side.pokemonLeft ? 'move splash' : '';
	}));
}

function hurtSides(b, fn) {
	const before = b.sides.map(side => side.active[0].hp);
	fn();
	return b.sides.filter((side, i) => side.active[0].hp < before[i]).map(side => side.id);
}

describe('Royale engine: N-player free-for-all', () => {
	afterEach(() => {
		if (battle) battle.destroy();
		battle = null;
	});

	describe('Format#playerCount', () => {
		it('should honour the Player Count rule in free-for-all formats only', () => {
			assert.equal(Dex.formats.get('gen9freeforall').playerCount, 4);
			assert.equal(Dex.formats.get('gen9randomroyale').playerCount, 4);
			assert.equal(Dex.formats.get('gen9randomroyale@@@!!Player Count = 8').playerCount, 8);
			assert.equal(Dex.formats.get('gen9randomroyale@@@!!Player Count = 2').playerCount, 2);
			assert.equal(Dex.formats.get('gen9freeforall@@@Player Count = 6').playerCount, 6);
			assert.equal(Dex.formats.get('gen9ou').playerCount, 2);
			assert.equal(Dex.formats.get('gen9doublesou').playerCount, 2);
			assert.equal(Dex.formats.get('gen8multirandombattle').playerCount, 4);
			assert.throws(() => Dex.formats.validate('gen9randomroyale@@@!!Player Count = 9'));
			assert.throws(() => Dex.formats.validate('gen9ou@@@Player Count = 3'));
		});
	});

	for (const n of [3, 5, 6, 8]) {
		it(`should create and run a ${n}-player battle`, () => {
			battle = createFFA(n);
			assert.equal(battle.sides.length, n);
			assert.equal(battle.activePerHalf, Math.ceil(n / 2));
			for (const [i, side] of battle.sides.entries()) {
				assert.equal(side.id, `p${i + 1}`);
				assert.equal(side.n, i);
				// ident letter = 'abcd'[column], column = floor(n / 2)
				assert.equal(side.active[0].getSlot(), `p${i + 1}${'abcd'[Math.floor(i / 2)]}`);
				assert.equal(battle.getAtSlot(side.active[0].getSlot()), side.active[0]);
				assert(side.foe && side.foe !== side, `p${i + 1} should have a legacy foe`);
			}
			const log = battle.log.join('\n');
			assert(log.includes(`|gametype|freeforall\n|playercount|${n}\n`), 'playercount right after gametype');
			assert(log.includes(`|player|p${n}|`));
			assert(log.includes(`|teamsize|p${n}|1`));
			assert(log.includes(`|switch|p${n}${'abcd'[Math.floor((n - 1) / 2)]}: Blissey|`));

			// every player can reach any other player (+column for the other half, -column for its own)
			const p1 = battle.p1.active[0];
			for (const side of battle.sides) {
				for (const target of battle.sides) {
					const source = side.active[0];
					const loc = source.getLocOf(target.active[0]);
					const column = Math.floor(target.n / 2) + 1;
					assert.equal(loc, (side.n % 2 === target.n % 2) ? -column : column);
					assert.equal(source.getAtLoc(loc), target.active[0]);
					assert.equal(battle.validTargetLoc(loc, source, 'normal'), side !== target);
				}
			}
			assert.equal(hurtSides(battle, () => choose(battle, ['move tackle +1'])).join(), 'p2');
			assert.equal(p1.lastMoveTargetLoc, 1);
		});
	}

	it('should not emit |playercount| outside free-for-all, and emit it for 4 players', () => {
		battle = common.createBattle([[BAG], [BAG]]);
		assert(!battle.log.some(line => line.startsWith('|playercount|')));
		battle.destroy();
		battle = createFFA(4);
		assert(battle.log.join('\n').includes('|gametype|freeforall\n|playercount|4\n'));
	});

	describe('Targeting', () => {
		it('should let single-target moves reach any opponent with ±1..±4 in an 8-player battle', () => {
			const teams = [];
			teams[7] = [ATTACKER];
			battle = createFFA(8, { teams });
			const expected = { '+1': 'p2', '+2': 'p4', '+3': 'p6', '+4': 'p8', '-2': 'p3', '-3': 'p5', '-4': 'p7' };
			for (const [loc, sideid] of Object.entries(expected)) {
				assert.equal(hurtSides(battle, () => choose(battle, [`move tackle ${loc}`])).join(), sideid, `tackle ${loc}`);
				assert.equal(hurtSides(battle, () => choose(battle, [`move aurasphere ${loc}`])).join(), sideid, `aura sphere ${loc}`);
			}
			// p8 (half 1, column 3) targets p1 with +1 and p2 with -1
			assert.equal(hurtSides(battle, () => choose(battle, ['move splash', undefined, undefined, undefined,
				undefined, undefined, undefined, 'move tackle +1'])).join(), 'p1');
			assert.equal(hurtSides(battle, () => choose(battle, ['move splash', undefined, undefined, undefined,
				undefined, undefined, undefined, 'move tackle -1'])).join(), 'p2');
			// own position and out-of-range positions are invalid
			assert.throws(() => battle.p1.choose('move tackle -1'), /Invalid target/);
			assert.throws(() => battle.p1.choose('move tackle +5'));
		});

		it('should treat adjacentFoe/adjacentAlly/any as normal targets and reject missing columns', () => {
			battle = createFFA(5);
			const p1 = battle.p1.active[0];
			for (const type of ['normal', 'any', 'adjacentFoe', 'adjacentAlly', 'randomNormal']) {
				assert(battle.validTargetLoc(-3, p1, type), `${type} -3 (p5)`);
				assert(battle.validTargetLoc(2, p1, type), `${type} +2 (p4)`);
				// with 5 players, half 1 has no third column
				assert(!battle.validTargetLoc(3, p1, type), `${type} +3 (empty)`);
				assert(!battle.validTargetLoc(-1, p1, type), `${type} self`);
			}
			assert(battle.validTargetLoc(-1, p1, 'adjacentAllyOrSelf'));
			assert(!battle.validTargetLoc(1, p1, 'adjacentAllyOrSelf'));
			assert.throws(() => battle.p1.choose('move tackle +3'), /Invalid target/);
		});

		it('should keep positions when a player is eliminated', () => {
			battle = createFFA(5, { teams: [[ATTACKER], [BAG], [{ species: 'Magikarp', level: 1, moves: ['splash'] }]] });
			const p3 = battle.p3.active[0];
			choose(battle, ['move tackle -2']);
			assert(p3.fainted);
			assert.equal(battle.p3.pokemonLeft, 0);
			assert(!battle.ended);
			// nobody shifts: p5 is still p5c at -3, and p3's slot is empty
			assert.equal(battle.p5.active[0].getSlot(), 'p5c');
			assert.equal(battle.p1.active[0].getAtLoc(-2), p3);
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move tackle -2', undefined, ''])), []);
			assert.equal(hurtSides(battle, () => choose(battle, ['move tackle -3', undefined, ''])).join(), 'p5');
			assert(battle.log.join('\n').includes('|switch|p5c: Blissey|'));
		});
	});

	describe('Royale Close Range Mod', () => {
		it('should let spread moves hit every foe without the rule', () => {
			battle = createFFA(8);
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move earthquake'])),
				['p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move hypervoice'])),
				['p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
		});

		it('should limit spread moves to columns within 1 (both halves) with the rule', () => {
			battle = createFFA(8, { closeRange: true });
			// p1 is column 0: columns 0-1
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move earthquake'])), ['p2', 'p3', 'p4']);
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move hypervoice'])), ['p2', 'p3', 'p4']);
			// single-target moves are unaffected
			assert.equal(hurtSides(battle, () => choose(battle, ['move tackle +4'])).join(), 'p8');
		});

		it('should center the range on the user column', () => {
			battle = createFFA(8, { teams: [[BAG], [BAG], [ATTACKER]], closeRange: true });
			// p3 is column 1: columns 0-2
			assert.deepEqual(hurtSides(battle, () => choose(battle, ['move splash', undefined, 'move earthquake'])),
				['p1', 'p2', 'p4', 'p5', 'p6']);
		});
	});

	describe('Side conditions', () => {
		it('should rotate Court Change side conditions clockwise among 6 players', () => {
			battle = createFFA(6);
			const conditions = ['tailwind', 'reflect', 'lightscreen', 'safeguard', 'mist', 'luckychant'];
			for (const [i, side] of battle.sides.entries()) side.addSideCondition(conditions[i], side.active[0]);
			choose(battle, ['move courtchange']);
			// clockwise: p1 -> p6 -> p4 -> p2 -> p5 -> p3 -> p1
			const next = { p1: 'p6', p6: 'p4', p4: 'p2', p2: 'p5', p5: 'p3', p3: 'p1' };
			for (const [i, side] of battle.sides.entries()) {
				const target = battle.getSide(next[side.id]);
				assert(target.sideConditions[conditions[i]], `${conditions[i]} should move from ${side.id} to ${target.id}`);
				assert.equal(target.sideConditions[conditions[i]].target, target);
				assert.equal(Object.keys(target.sideConditions).length, 1);
			}
		});

		it('should keep the 4-player Court Change rotation', () => {
			battle = createFFA(4);
			const conditions = ['tailwind', 'reflect', 'lightscreen', 'safeguard'];
			for (const [i, side] of battle.sides.entries()) side.addSideCondition(conditions[i], side.active[0]);
			choose(battle, ['move courtchange']);
			const next = { p1: 'p4', p4: 'p2', p2: 'p3', p3: 'p1' };
			for (const [i, side] of battle.sides.entries()) {
				assert(battle.getSide(next[side.id]).sideConditions[conditions[i]]);
			}
		});

		it('should set Toxic Spikes and Sticky Web on every foe and credit the setter in a 6-player battle', () => {
			const teams = [[ATTACKER]];
			for (let i = 1; i < 6; i++) {
				teams.push([{ species: 'Blissey', ability: 'naturalcure', moves: ['splash'] },
					{ species: 'Chansey', ability: 'naturalcure', moves: ['splash'] }]);
			}
			battle = createFFA(6, { teams });
			choose(battle, ['move toxicspikes']);
			choose(battle, ['move stickyweb']);
			for (const side of battle.sides.slice(1)) {
				assert(side.sideConditions['toxicspikes'], `${side.id} toxic spikes`);
				assert(side.sideConditions['stickyweb'], `${side.id} sticky web`);
				assert.equal(side.sideConditions['toxicspikes'].sourceSlot, 'p1a');
			}
			assert(!battle.p1.sideConditions['toxicspikes']);
			choose(battle, ['move splash', undefined, undefined, undefined, undefined, 'switch 2']);
			const chansey = battle.p6.active[0];
			assert.equal(chansey.species.name, 'Chansey');
			assert.equal(chansey.status, 'psn');
			assert.statStage(chansey, 'spe', -1);
			// Synchronize does not reflect Toxic Spikes, and nobody else is affected
			assert.equal(battle.p1.active[0].status, '');
		});
	});

	describe('Streams and protocol', () => {
		it('should split |split|pK and player streams for p5..p8', async () => {
			const channels = extractChannelMessages('|split|p7\n|secret\n|public\n|common', [-1, 0, 3, 7, 8]);
			assert.deepEqual(channels[7], ['|secret', '|common']);
			assert.deepEqual(channels[8], ['|public', '|common']);
			assert.deepEqual(channels[0], ['|public', '|common']);
			assert.deepEqual(channels[-1], ['|secret', '|common']);

			const streams = BattleStreams.getPlayerStreams(new BattleStreams.BattleStream());
			const spec = { formatid: 'gen9freeforallrandombattle@@@Player Count = 8', seed: [1, 2, 3, 4] };
			let input = `>start ${JSON.stringify(spec)}`;
			for (let i = 1; i <= 8; i++) input += `\n>player p${i} ${JSON.stringify({ name: `Bot ${i}`, seed: [i, i, i, i] })}`;
			void streams.omniscient.write(input);

			for (const id of ['p5', 'p6', 'p7', 'p8']) {
				let chunk = '';
				while (!chunk.includes('|request|')) chunk = await streams[id].read();
				const request = JSON.parse(chunk.slice(chunk.indexOf('|request|') + 9));
				assert.equal(request.side.id, id);
			}
			let log = '';
			while (!log.includes('|turn|1')) log += await streams.spectator.read() + '\n';
			assert(log.includes('|playercount|8'));
			assert(log.includes('|switch|p8d: '));
			assert(log.includes('|poke|p8|') || log.includes('|teamsize|p8|'));

			// p5's choice goes through its own stream
			void streams.p5.write('move 1');
			void streams.omniscient.write('>forcewin p6');
			let end = '';
			while (!end.includes('|win|')) end += await streams.omniscient.read() + '\n';
			assert(end.includes('|win|Bot 6'));
			void streams.omniscient.writeEnd();
		});

		it('should report every player in the end log', () => {
			let endData = null;
			battle = new Battle({
				formatid: 'gen9freeforallrandombattle@@@Player Count = 6',
				seed: [5, 6, 7, 8],
				send: (type, data) => {
					if (type === 'end') endData = JSON.parse(data);
				},
			});
			for (let i = 1; i <= 6; i++) battle.setPlayer(`p${i}`, { name: `Bot ${i}`, seed: [i, 2, 3, 4] });
			assert.throws(() => battle.setPlayer('p7', { name: 'Bot 7' }));
			battle.win('p3');
			battle.sendUpdates();
			assert.equal(endData.winner, 'Bot 3');
			assert.deepEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map(id => endData[id]),
				['Bot 1', 'Bot 2', 'Bot 3', 'Bot 4', 'Bot 5', 'Bot 6']);
			assert(endData.p6team);
			assert.equal(endData.score.length, 6);
		});

		it('should serialize and deserialize a 6-player battle', () => {
			battle = createFFA(6);
			choose(battle, ['move tackle +3']);
			const restored = Battle.fromJSON(JSON.stringify(battle.toJSON()));
			assert.equal(restored.sides.length, 6);
			assert.equal(restored.p6.active[0].hp, battle.p6.active[0].hp);
			assert.equal(restored.p6.foe, restored.p5);
			restored.destroy();
		});
	});

	describe('AI smoke test', () => {
		for (const [n, seed] of [[8, [1, 2, 3, 4]], [8, [5, 6, 7, 8]], [8, [9, 10, 11, 12]], [5, [13, 14, 15, 16]], [3, [17, 18, 19, 20]]]) {
			it(`should finish a ${n}-player random battle (seed ${seed})`, async () => {
				await new Runner({
					format: `gen9freeforallrandombattle@@@Player Count = ${n}`,
					prng: seed,
					error: true,
				}).run();
			});
		}
	});
});
