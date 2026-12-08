/**
 * Tests for Random Royale on the server: the commands (server/chat-plugins/royale.ts), challenge battles with
 * 8 slots that the challenger can start early (RoomBattle#royaleStartNow) and the generic p1..p8 slot helpers.
 */

'use strict';

const assert = require('assert').strict;

const { makeUser, destroyUser } = require('../users-utils');
const royale = require('../../dist/server/chat-plugins/royale');
const { slotForNum, numForSlot, MAX_BATTLE_PLAYERS, royaleFormatForPlayers } = require('../../dist/server/room-battle');

describe('Random Royale', () => {
	let room;
	let users = [];

	/** Makes a user in the test room; everything the server sends to them ends up in `user.received`. */
	function makePlayer(name) {
		const user = makeUser(name, `10.7.${users.length}.1`);
		user.received = [];
		for (const connection of user.connections) {
			connection.send = data => { user.received.push(data); };
			connection.sendTo = (roomid, data) => { user.received.push(data); };
		}
		user.joinRoom(room);
		users.push(user);
		return user;
	}

	/**
	 * Runs a chat command. Resolves to `false` if the server answered with an error or a popup, `true` otherwise
	 * (`Chat.parse` itself returns `false` for commands that return nothing, so its result can't be used).
	 */
	async function run(user, command, targetRoom = room) {
		user.received.length = 0;
		await Chat.parse(command, targetRoom, user, user.connections[0]);
		return !user.received.some(line => line.includes('|error|') || line.includes('|popup|'));
	}

	function lastError(user) {
		return user.received.find(line => line.includes('|error|')) || '';
	}

	before(() => {
		Chat.loadPlugins();
		Rooms.global.addChatRoom('Royale Test');
		room = Rooms.get('royaletest');
		room.persist = true;
	});

	afterEach(() => {
		for (const user of users) {
			// destroyUser skips users that already disconnected, which would leave their names taken
			if (user.connected) destroyUser(user);
			else user.destroy();
		}
		users = [];
	});

	after(() => {
		room.destroy();
	});

	describe('slot helpers', () => {
		it('should support 8 players', () => {
			assert.equal(MAX_BATTLE_PLAYERS, 8);
			assert.equal(royale.MAX_PLAYERS, 8);
		});

		it('should map player numbers to slots and back for p1 to p8', () => {
			for (let num = 1; num <= 8; num++) {
				assert.equal(slotForNum(num), `p${num}`);
				assert.equal(numForSlot(`p${num}`), num);
			}
		});

		it('should reject anything that is not p1 to p8', () => {
			for (const slot of ['', 'p0', 'p9', 'p10', 'P1', 'p', 'p1 ', 'q1', 'p1a', '1']) {
				assert.equal(numForSlot(slot), 0, slot);
			}
			assert.throws(() => slotForNum(0), RangeError);
			assert.throws(() => slotForNum(9), RangeError);
			assert.throws(() => slotForNum(1.5), RangeError);
		});
	});

	describe('rules', () => {
		it('should accept empty input as the default rules', () => {
			assert.equal(royale.parseRules('').code, 'gen9randomroyale');
			assert.equal(royale.parseRules('   ').code, 'gen9randomroyale');
			assert.equal(royale.parseRules('gen9randomroyale').code, 'gen9randomroyale');
		});

		it('should accept full codes and bare rules', () => {
			const rules = '!!Royale Eras = 7/8/9, Royale Unique Species, !Royale Bounty Mod, !!Royale Storm = 0, Royale Min Mega = 1';
			const full = royale.parseRules(`gen9randomroyale@@@${rules}`).code;
			const bare = royale.parseRules(rules).code;
			assert.equal(full, bare);
			assert(full.startsWith('gen9randomroyale@@@'));
			// the validated code is a valid format
			assert.equal(Dex.formats.get(full).exists, true);
			const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(full));
			assert.equal(ruleTable.valueRules.get('royaleeras'), '7/8/9');
			assert.equal(ruleTable.valueRules.get('royalestorm'), '0');
			assert(ruleTable.has('royaleuniquespecies'));
			assert(!ruleTable.has('royalebountymod'));
		});

		it('should accept the format name in any case', () => {
			assert.equal(
				royale.parseRules('Gen9RandomRoyale@@@Royale Unique Species').code,
				royale.parseRules('Royale Unique Species').code
			);
		});

		it('should reject invalid rules with a Spanish message', () => {
			for (const input of [
				'Not A Real Rule',
				'!!Royale Eras = 4',
				'!!Royale Gimmicks = mega, Royale Min Tera = 2',
				'!!Royale Storm = -1',
				'gen9randomroyale@@@Royale Harass Mod', // changes nothing
			]) {
				assert.throws(() => royale.parseRules(input), /Reglas inválidas/, input);
			}
		});

		it('should reject codes of other formats', () => {
			assert.throws(() => royale.parseRules('gen9ou@@@Royale Unique Species'), /gen9randomroyale/);
			assert.throws(() => royale.parseRules('x'.repeat(royale.MAX_CODE_LENGTH + 1)), /demasiado largo/);
		});

		it('should drop Player Count (it is set when the battle starts) and validate its value', () => {
			const parsed = royale.parseRules('!!Player Count = 6, Royale Unique Species');
			assert.equal(parsed.ignoredPlayerCount, 6);
			assert(!/player count/i.test(parsed.code));
			assert.equal(royale.parseRules('Player Count = 4').code, 'gen9randomroyale');
			for (const count of ['1', '9', 'x', '']) {
				assert.throws(() => royale.parseRules(`!!Player Count = ${count}`), /entre 2 y 8/, count);
			}
		});

		it('should set the format to the number of players who joined', () => {
			assert.equal(royaleFormatForPlayers('gen9randomroyale', 3), 'gen9randomroyale@@@!!Player Count = 3');
			assert.equal(royaleFormatForPlayers('gen9randomroyale', 8), 'gen9randomroyale');
			assert.equal(
				royaleFormatForPlayers('gen9randomroyale@@@Royale Unique Species,!!Player Count = 6', 5),
				'gen9randomroyale@@@Royale Unique Species,!!Player Count = 5'
			);
			for (let count = 2; count <= 8; count++) {
				const format = Dex.formats.validate(royaleFormatForPlayers('gen9randomroyale@@@Royale Unique Species', count));
				assert.equal(Dex.formats.get(format).playerCount, count);
				assert(Dex.formats.getRuleTable(Dex.formats.get(format)).has('royaleuniquespecies'));
			}
			// formats without Player Count in their ruleset get a plain entry
			assert.equal(royaleFormatForPlayers('gen9freeforallrandombattle', 6), 'gen9freeforallrandombattle@@@Player Count = 6');
		});

		it('should describe the rules in Spanish', () => {
			const lines = royale.describeRules(royale.parseRules('!!Royale Eras = 7/8/9, Royale Unique Species, !Royale Bounty Mod, !!Royale Storm = 0').code);
			const text = lines.join('\n');
			assert(text.includes('Eras: 7, 8, 9'), text);
			assert(/Especies únicas.*: sí/.test(text), text);
			assert(/Remate.*: no/.test(text), text);
			assert(text.includes('Tormenta: desactivada'), text);
			assert(text.includes('Megaevolución'), text);
			const gimmickless = royale.describeRules(royale.parseRules('!!Royale Gimmicks = none, !!Royale Storm = 12').code).join('\n');
			assert(gimmickless.includes('Mecánicas: ninguna'), gimmickless);
			assert(gimmickless.includes('desde el turno 12'), gimmickless);
		});
	});

	describe('challenge battles', () => {
		const wait = ms => new Promise(resolve => {
			setTimeout(resolve, ms);
		});
		let battleRoom = null;
		let host, second;

		/** A battle as /challenge creates it: the two players, the rest of the slots empty. */
		function createChallenge(format = 'gen9randomroyale') {
			host = makePlayer('Royale Host');
			second = makePlayer('Royale Second');
			battleRoom = Rooms.createBattle({
				format,
				players: [{ user: host }, { user: second }],
				rated: false,
				delayedStart: 'multi',
			});
			return battleRoom.battle;
		}

		/** Invites a new user into the first free slot; they accept. */
		async function invite(name) {
			const user = makePlayer(name);
			const slot = battleRoom.battle.players.find(player => !player.id && !player.invite).slot;
			assert(await run(host, `/addplayer ${user.name}, ${slot}`, battleRoom), host.received.join('\n'));
			user.joinRoom(battleRoom);
			assert(battleRoom.battle.joinGame(user));
			return user;
		}

		afterEach(() => {
			for (const user of users) {
				for (const challenge of [...Ladders.challenges.get(user.id) || []]) Ladders.challenges.remove(challenge);
			}
			battleRoom?.destroy();
			battleRoom = null;
		});

		it('should open 8 slots and wait for players', () => {
			const battle = createChallenge();
			assert(battle.isRoyale);
			assert.equal(battle.playerCap, 8);
			assert.deepEqual(battle.players.map(p => p.slot), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
			assert.equal(battle.started, false);
		});

		it('should show the start button to the challenger only, with the number of players', async () => {
			const battle = createChallenge();
			assert(battle.royaleStartHTML(host).includes('Empezar ya (2 jugadores)'));
			assert(battle.royaleStartHTML(host).includes('/royale start'));
			assert(!battle.royaleStartHTML(second).includes('/royale start'));
			assert(battle.royaleStartHTML(second).includes('Royale Host'));
			await invite('Royale Third');
			assert(battle.royaleStartHTML(host).includes('Empezar ya (3 jugadores)'));
		});

		it('should let only the challenger start, and only in a Royale battle that has not started', async () => {
			createChallenge();
			assert.equal(await run(second, '/royale start', battleRoom), false);
			assert(lastError(second).includes('Solo Royale Host'), lastError(second));
			assert.equal(await run(host, '/royale start'), false);
			assert.equal(battleRoom.battle.started, false);
			assert(await run(host, '/royale start', battleRoom), host.received.join('\n'));
			assert.equal(await run(host, '/royale start', battleRoom), false);
			assert(lastError(host).includes('ya ha empezado'), lastError(host));
		});

		for (const count of [2, 3, 5, 7]) {
			it(`should start early with ${count} players`, async () => {
				const battle = createChallenge('gen9randomroyale@@@Royale Unique Species');
				for (let i = 3; i <= count; i++) await invite(`Royale Guest ${i}`);
				assert(await run(host, '/royale start', battleRoom), host.received.join('\n'));
				assert(battle.started);
				assert.equal(battle.playerCap, count);
				assert.equal(battle.players.length, count);
				assert.deepEqual(battle.players.map(p => p.id), users.map(u => u.id));
				for (let num = 1; num <= count; num++) {
					const slot = `p${num}`;
					const player = battle.getPlayerBySlot(slot);
					assert.equal(battle[slot], player);
					assert.equal(player.num, num);
					assert.equal(player.getUser(), users[num - 1]);
					assert(users[num - 1].games.has(battleRoom.roomid));
				}
				for (let num = count + 1; num <= 8; num++) assert.equal(battle[`p${num}`], null);
				// the new simulator has exactly that many sides, and every player gets a team and a request
				await wait(150);
				const log = battleRoom.log.log.join('\n');
				assert(log.includes(`|playercount|${count}`), log);
				for (let num = 1; num <= count; num++) {
					assert(log.includes(`|player|p${num}|${users[num - 1].name}|`), `p${num} should have joined: ${log}`);
				}
				assert(!log.includes('simulator process crashed'), log);
				for (const [i, user] of users.entries()) {
					assert(user.received.some(line => line.includes('|request|')), `p${i + 1} should have a request`);
				}
			});
		}

		it('should start on its own when the 8 slots are full', async () => {
			const battle = createChallenge();
			for (let i = 3; i <= 8; i++) await invite(`Royale Guest ${i}`);
			assert(battle.started);
			assert.equal(battle.playerCap, 8);
			await wait(150);
			assert(battleRoom.log.log.join('\n').includes('|playercount|8'));
		});

		describe('leader', () => {
			it('should give the rules button to the leader only', () => {
				const battle = createChallenge();
				assert(battle.royaleStartHTML(host).includes(`/royalepanel ${battleRoom.roomid} gen9randomroyale`));
				assert(!battle.royaleStartHTML(second).includes('/royalepanel'));
			});

			it('should show the rules of the waiting room to every player', async () => {
				const battle = createChallenge('gen9randomroyale@@@Royale Unique Species');
				for (const viewer of [host, second]) {
					assert(battle.royaleStartHTML(viewer).includes('Especies únicas (ninguna especie se repite en toda la batalla): sí'));
				}
				assert(await run(host, '/royale setrules Royale Min Tera = 2', battleRoom), host.received.join('\n'));
				assert(battle.royaleStartHTML(second).includes('Especies únicas (ninguna especie se repite en toda la batalla): no'));
				assert(battle.royaleStartHTML(second).includes('Teracristalización por equipo: 2'));
			});

			it('should let only the leader change the rules before the start', async () => {
				const battle = createChallenge();
				assert.equal(await run(second, '/royale setrules Royale Trainers', battleRoom), false);
				assert(lastError(second).includes('Solo Royale Host'), lastError(second));
				assert.equal(await run(host, '/royale setrules Royale Nonexistent Rule', battleRoom), false);
				assert.equal(battle.format, 'gen9randomroyale');
				assert(await run(host, '/royale setrules Royale Trainers, !!Player Count = 3', battleRoom), host.received.join('\n'));
				assert.equal(battle.format, 'gen9randomroyale@@@Royale Trainers');
				assert.equal(battle.playerCap, 8);
				assert(battleRoom.log.log.join('\n').includes('cambió las reglas'));
				await invite('Royale Third');
				assert(await run(host, '/royale start', battleRoom), host.received.join('\n'));
				assert.equal(await run(host, '/royale setrules Royale Unique Species', battleRoom), false);
				await wait(150);
				const log = battleRoom.log.log.join('\n');
				assert(log.includes('|rule|Royale Trainers'), log);
				assert(log.includes('|playercount|3'), log);
			});

			it('should use the new rules when the 8 slots fill', async () => {
				const battle = createChallenge();
				assert(await run(host, '/royale setrules Royale Trainers', battleRoom), host.received.join('\n'));
				for (let i = 3; i <= 8; i++) await invite(`Royale Guest ${i}`);
				assert(battle.started);
				await wait(150);
				const log = battleRoom.log.log.join('\n');
				assert(log.includes('|rule|Royale Trainers'), log);
				assert(log.includes('|playercount|8'), log);
				for (let num = 1; num <= 8; num++) assert(log.includes(`|player|p${num}|${users[num - 1].name}|`), log);
				assert(!log.includes('simulator process crashed'), log);
			});

			it('should pass the leadership on when the leader leaves the game', async () => {
				const battle = createChallenge();
				const third = await invite('Royale Third');
				assert(battle.leaveGame(host));
				assert([second.id, third.id].includes(battle.royaleLeader().id));
				const leader = battle.royaleLeader().id === second.id ? second : third;
				assert(battle.royaleStartHTML(leader).includes('/royale start'));
				assert(battleRoom.log.log.join('\n').includes('dirige ahora la sala'));
				assert.equal(await run(host, '/royale start', battleRoom), false);
				assert(await run(leader, '/royale setrules Royale Trainers', battleRoom), leader.received.join('\n'));
				assert(await run(leader, '/royale start', battleRoom), leader.received.join('\n'));
				assert.equal(battle.playerCap, 2);
			});

			it('should pass the leadership on when the leader leaves the room, preferring players in it', async () => {
				const battle = createChallenge();
				const third = await invite('Royale Third');
				second.leaveRoom(battleRoom);
				host.joinRoom(battleRoom);
				host.leaveRoom(battleRoom);
				assert.equal(battle.royaleLeader().id, third.id);
				assert.equal(battle.p1.id, host.id);
				// leaving the room again doesn't move it: only the leader passes it on
				host.joinRoom(battleRoom);
				host.leaveRoom(battleRoom);
				assert.equal(battle.royaleLeader().id, third.id);
			});

			it('should let any player invite more players', async () => {
				const battle = createChallenge();
				const invitee = makePlayer('Royale Friend');
				assert(await run(second, `/addplayer ${invitee.name}, p3`, battleRoom), second.received.join('\n'));
				assert.equal(battle.p3.invite, invitee.id);
			});
		});

		it('should clear every slot when the battle is destroyed', async () => {
			const battle = createChallenge();
			await invite('Royale Third');
			assert(await run(host, '/royale start', battleRoom));
			battleRoom.destroy();
			for (let num = 1; num <= 8; num++) assert.equal(battle[`p${num}`], null);
			assert.deepEqual(battle.players, []);
			battleRoom = null;
		});

		describe('/addplayer', () => {
			it('should invite players into p5 to p8', async () => {
				const battle = createChallenge();
				for (const slot of ['p5', 'p6', 'p7', 'p8']) {
					const invitee = makePlayer(`Royale Invitee ${slot}`);
					assert(await run(host, `/addplayer ${invitee.name}, ${slot}`, battleRoom), host.received.join('\n'));
					assert.equal(battle[slot].invite, invitee.id);
					assert(Ladders.challenges.search(host.id, invitee.id));
				}
				assert.equal(battle.p3.invite, '');
				// a taken slot can't be invited again
				assert.equal(await run(host, `/addplayer ${makePlayer('Royale Late').name}, p8`, battleRoom), false);
			});

			it('should reject slots outside p1 to p8', async () => {
				createChallenge();
				const invitee = makePlayer('Royale Invitee');
				for (const slot of ['p0', 'p9', 'p', 'x', '']) {
					assert.equal(await run(host, `/addplayer ${invitee.name}, ${slot}`, battleRoom), false, slot);
				}
				assert.equal(battleRoom.battle.players.filter(p => p.invite).length, 0);
			});

			it('should reject slots beyond the battle\'s player count', async () => {
				const battle = createChallenge('gen9randomroyale@@@!!Player Count = 4');
				assert.equal(battle.playerCap, 4);
				const invitee = makePlayer('Royale Invitee');
				assert.equal(await run(host, `/addplayer ${invitee.name}, p5`, battleRoom), false);
				assert.equal(battle.getPlayerBySlot('p5'), null);
				assert(await run(host, `/addplayer ${invitee.name}, p4`, battleRoom), host.received.join('\n'));
				assert.equal(battle.p4.invite, invitee.id);
			});
		});
	});

	describe('presets', () => {
		/** An in-memory stand-in for the JSON file. */
		function makeStorage() {
			return {
				content: null,
				writes: 0,
				read() {
					return this.content;
				},
				write(json) {
					this.content = json;
					this.writes++;
				},
			};
		}

		describe('store', () => {
			it('should save, list, get and delete presets per user', () => {
				const store = new royale.RoyalePresetStore(makeStorage());
				const code = royale.parseRules('Royale Unique Species').code;
				assert.deepEqual(store.list('alice'), []);
				assert.equal(store.set('alice', 'My Preset', code), 'created');
				assert.equal(store.set('alice', 'Other', 'gen9randomroyale'), 'created');
				assert.equal(store.set('bob', 'My Preset', 'gen9randomroyale'), 'created');
				assert.deepEqual(store.list('alice').map(p => p.name), ['My Preset', 'Other']);
				assert.deepEqual(store.get('alice', 'my preset'), { name: 'My Preset', code });
				assert.equal(store.get('alice', 'missing'), null);
				assert.equal(store.get('bob', 'My Preset').code, 'gen9randomroyale');
				assert.equal(store.delete('alice', 'MY PRESET'), true);
				assert.equal(store.delete('alice', 'My Preset'), false);
				assert.deepEqual(store.list('alice').map(p => p.name), ['Other']);
				assert.equal(store.list('bob').length, 1);
			});

			it('should overwrite a preset with the same name', () => {
				const store = new royale.RoyalePresetStore(makeStorage());
				assert.equal(store.set('alice', 'Mine', 'gen9randomroyale'), 'created');
				assert.equal(store.set('alice', ' mine ', 'gen9randomroyale@@@Royale Unique Species'), 'updated');
				assert.equal(store.list('alice').length, 1);
				assert.equal(store.get('alice', 'mine').code, 'gen9randomroyale@@@Royale Unique Species');
			});

			it('should allow at most 20 presets per user', () => {
				const store = new royale.RoyalePresetStore(makeStorage());
				for (let i = 1; i <= royale.MAX_PRESETS; i++) store.set('alice', `Preset ${i}`, 'gen9randomroyale');
				assert.equal(store.list('alice').length, 20);
				assert.throws(() => store.set('alice', 'One too many', 'gen9randomroyale'), /máximo/);
				assert.equal(store.list('alice').length, 20);
				// overwriting is still fine, and so is another user
				assert.equal(store.set('alice', 'Preset 7', 'gen9randomroyale'), 'updated');
				assert.equal(store.set('bob', 'Mine', 'gen9randomroyale'), 'created');
				// deleting makes room
				store.delete('alice', 'Preset 1');
				assert.equal(store.set('alice', 'One too many', 'gen9randomroyale'), 'created');
			});

			it('should reject bad names', () => {
				const store = new royale.RoyalePresetStore(makeStorage());
				assert.throws(() => store.set('alice', '', 'gen9randomroyale'), /nombre/);
				assert.throws(() => store.set('alice', '!!!', 'gen9randomroyale'), /letras o números/);
				assert.throws(() => store.set('alice', 'x'.repeat(31), 'gen9randomroyale'), /30 caracteres/);
				assert.equal(store.list('alice').length, 0);
			});

			it('should persist to storage and load back', () => {
				const storage = makeStorage();
				const store = new royale.RoyalePresetStore(storage);
				assert.equal(storage.writes, 0);
				store.set('alice', 'Mine', 'gen9randomroyale@@@Royale Unique Species');
				store.set('bob', 'Theirs', 'gen9randomroyale');
				assert.equal(storage.writes, 2);
				assert.deepEqual(JSON.parse(storage.content), {
					alice: { mine: { name: 'Mine', code: 'gen9randomroyale@@@Royale Unique Species' } },
					bob: { theirs: { name: 'Theirs', code: 'gen9randomroyale' } },
				});

				const reloaded = new royale.RoyalePresetStore(storage);
				assert.deepEqual(reloaded.list('alice'), [{ name: 'Mine', code: 'gen9randomroyale@@@Royale Unique Species' }]);
				assert.deepEqual(reloaded.list('bob'), [{ name: 'Theirs', code: 'gen9randomroyale' }]);

				store.delete('bob', 'Theirs');
				assert.deepEqual(JSON.parse(storage.content), {
					alice: { mine: { name: 'Mine', code: 'gen9randomroyale@@@Royale Unique Species' } },
				});
			});

			it('should survive a corrupt or odd storage and names like Object.prototype keys', () => {
				for (const content of ['not json', 'null', '[]', '{"alice": 5}', '{"alice": {"x": 1}}']) {
					const store = new royale.RoyalePresetStore({ read: () => content, write() {} });
					assert.deepEqual(store.list('alice'), [], content);
				}
				const store = new royale.RoyalePresetStore(makeStorage());
				assert.equal(store.get('constructor', 'constructor'), null);
				store.set('constructor', 'constructor', 'gen9randomroyale');
				assert.equal(store.get('constructor', 'constructor').code, 'gen9randomroyale');
				assert.equal(store.get('toString', 'x'), null);
			});

			it('should use the documented file', () => {
				assert.equal(royale.PRESETS_PATH, 'config/chat-plugins/royale-presets.json');
			});
		});

		describe('commands', () => {
			let originalStorePresets;
			beforeEach(() => {
				// the shared store, with a throwaway storage
				originalStorePresets = royale.presetStore.users;
				royale.presetStore.users.clear();
			});
			afterEach(() => {
				royale.presetStore.users.clear();
				assert.equal(royale.presetStore.users, originalStorePresets);
			});

			it('should save, list, load and delete presets', async () => {
				const host = makePlayer('Royale Host');
				assert.notEqual(await run(host, '/royale save Fast, Royale Unique Species, !!Royale Storm = 5'), false);
				const code = royale.parseRules('Royale Unique Species, !!Royale Storm = 5').code;
				assert.deepEqual(royale.presetStore.list(host.id), [{ name: 'Fast', code }]);

				await run(host, '/royale presets');
				assert(host.received.join('\n').includes('Fast'), host.received.join('\n'));

				assert.notEqual(await run(host, '/royale load fast'), false);
				assert(host.received.join('\n').includes('/challenge'), host.received.join('\n'));

				assert.notEqual(await run(host, '/royale deletepreset FAST'), false);
				assert.deepEqual(royale.presetStore.list(host.id), []);
				assert.equal(await run(host, '/royale deletepreset FAST'), false);
				assert.equal(await run(host, '/royale load fast'), false);
			});

			it('should save the rules of the battle when no code is given', async () => {
				const host = makePlayer('Royale Host');
				const battleRoom = Rooms.createBattle({
					format: 'gen9randomroyale@@@Royale Unique Species',
					players: [{ user: host }, { user: makePlayer('Royale Second') }],
					rated: false,
					delayedStart: 'multi',
				});
				try {
					assert.notEqual(await run(host, '/royale save Current', battleRoom), false);
					assert.equal(royale.presetStore.get(host.id, 'current').code, royale.parseRules('Royale Unique Species').code);
					assert.equal(await run(host, '/royale save Nope'), false);
				} finally {
					battleRoom.destroy();
				}
			});

			it('should validate the code of a preset', async () => {
				const host = makePlayer('Royale Host');
				assert.equal(await run(host, '/royale save Broken, Not A Rule'), false);
				assert(lastError(host).includes('Reglas inválidas'), lastError(host));
				assert.deepEqual(royale.presetStore.list(host.id), []);
			});

			it('should keep presets separate between users and enforce the limit', async () => {
				const host = makePlayer('Royale Host');
				const other = makePlayer('Royale Other');
				for (let i = 1; i <= royale.MAX_PRESETS; i++) {
					assert.notEqual(await run(host, `/royale save Preset ${i}, Royale Unique Species`), false);
				}
				assert.equal(await run(host, '/royale save Too Many, Royale Unique Species'), false);
				assert(lastError(host).includes('máximo'), lastError(host));
				assert.equal(royale.presetStore.list(host.id).length, 20);
				assert.notEqual(await run(other, '/royale save Mine, Royale Unique Species'), false);
				assert.equal(await run(other, '/royale load Preset 1'), false);
				assert.equal(royale.presetStore.list(other.id).length, 1);
			});
		});
	});

	describe('/royale rules', () => {
		it('should describe a code', async () => {
			const user = makePlayer('Royale Reader');
			assert(await run(user, '/royale rules Royale Unique Species'));
			assert(user.received.join('\n').includes('Especies únicas'), user.received.join('\n'));
			assert.equal(await run(user, '/royale rules Not A Rule'), false);
		});
	});
});
