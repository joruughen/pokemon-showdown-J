/**
 * Tests for the Random Royale lobby (server/chat-plugins/royale.ts) and the generic p1..p8 slot helpers.
 */

'use strict';

const assert = require('assert').strict;

const { Utils } = require('../../dist/lib');
const { makeUser, destroyUser } = require('../users-utils');
const royale = require('../../dist/server/chat-plugins/royale');
const { slotForNum, numForSlot, MAX_BATTLE_PLAYERS } = require('../../dist/server/room-battle');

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

	/**
	 * Replaces `Rooms.createBattle` with `replacement` (the real one is not used) and returns a function that
	 * puts the original back. The options of every call are pushed to `created`.
	 */
	function stubCreateBattle(replacement, created = []) {
		const original = Rooms.createBattle;
		Rooms.createBattle = options => {
			created.push(options);
			return replacement(options);
		};
		return () => {
			Rooms.createBattle = original;
		};
	}

	function lobbyOf(roomid = room.roomid) {
		return royale.lobbies.get(roomid);
	}

	before(() => {
		Chat.loadPlugins();
		Rooms.global.addChatRoom('Royale Test');
		room = Rooms.get('royaletest');
		room.persist = true;
	});

	afterEach(() => {
		for (const lobby of [...royale.lobbies.values()]) lobby.close();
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

		it('should drop Player Count (the lobby sets it) and validate its value', () => {
			const parsed = royale.parseRules('!!Player Count = 6, Royale Unique Species');
			assert.equal(parsed.ignoredPlayerCount, 6);
			assert(!/player count/i.test(parsed.code));
			assert.equal(royale.parseRules('Player Count = 4').code, 'gen9randomroyale');
			for (const count of ['1', '9', 'x', '']) {
				assert.throws(() => royale.parseRules(`!!Player Count = ${count}`), /entre 2 y 8/, count);
			}
		});

		it('should set Player Count from the number of players, replacing any existing entry', () => {
			const code = royale.parseRules('Royale Unique Species').code;
			for (let count = 2; count <= 8; count++) {
				const battleCode = royale.buildBattleCode(code, count);
				const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(battleCode));
				assert.equal(ruleTable.valueRules.get('playercount'), `${count}`);
				assert(ruleTable.has('royaleuniquespecies'));
			}
			// existing entries in a hand-made code are replaced
			const battleCode = royale.buildBattleCode('gen9randomroyale@@@!!Player Count = 8,Royale Unique Species', 3);
			assert.equal(Dex.formats.getRuleTable(Dex.formats.get(battleCode)).valueRules.get('playercount'), '3');
			assert.equal(battleCode.split(/player count/i).length, 2);
			assert.throws(() => royale.buildBattleCode(code, 1), RangeError);
			assert.throws(() => royale.buildBattleCode(code, 9), RangeError);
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

	describe('lobby', () => {
		it('should create a lobby with the creator as host and first player', async () => {
			const host = makePlayer('Royale Host');
			assert.notEqual(await run(host, '/royale new'), false);
			const lobby = lobbyOf();
			assert(lobby);
			assert.equal(lobby.host, host.id);
			assert.deepEqual([...lobby.players.keys()], [host.id]);
			assert.equal(lobby.code, 'gen9randomroyale');
		});

		it('should create a lobby with rules', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new !!Royale Eras = 8/9, Royale Unique Species');
			assert.equal(lobbyOf().code, royale.parseRules('!!Royale Eras = 8/9, Royale Unique Species').code);
			await run(host, '/royale rules gen9randomroyale@@@!!Royale Storm = 0');
			assert.equal(lobbyOf().code, royale.parseRules('!!Royale Storm = 0').code);
		});

		it('should not create a lobby with invalid rules', async () => {
			const host = makePlayer('Royale Host');
			assert.equal(await run(host, '/royale new gen9randomroyale@@@Nope Nope'), false);
			assert(lastError(host).includes('Reglas inválidas'), lastError(host));
			assert.equal(lobbyOf(), undefined);
		});

		it('should allow only one lobby per room', async () => {
			const host = makePlayer('Royale Host');
			const other = makePlayer('Royale Other');
			await run(host, '/royale new');
			const lobby = lobbyOf();
			assert.equal(await run(other, '/royale new'), false);
			assert(lastError(other).includes('Ya hay un lobby'), lastError(other));
			assert.equal(lobbyOf(), lobby);
			assert.equal(lobby.host, host.id);
		});

		it('should not create a lobby for someone who is not in the room', async () => {
			const host = makePlayer('Royale Host');
			host.leaveRoom(room);
			await run(host, '/royale new');
			assert.equal(lobbyOf(), undefined);
		});

		it('should not create a lobby inside a battle room', async () => {
			const host = makePlayer('Royale Host');
			const battleRoom = Rooms.createGameRoom('battle-gen9customgame-90001', 'Test', {});
			try {
				assert.equal(await run(host, '/royale new', battleRoom), false);
				assert.equal(lobbyOf('battle-gen9customgame-90001'), undefined);
			} finally {
				battleRoom.destroy();
			}
		});

		it('should require a lobby for the other commands', async () => {
			const user = makePlayer('Royale User');
			for (const command of ['join', 'leave', 'start', 'code', 'rules gen9randomroyale', 'kick Someone']) {
				assert.equal(await run(user, `/royale ${command}`), false, command);
				assert(lastError(user).includes('No hay ningún lobby'), `${command}: ${lastError(user)}`);
			}
		});

		it('should let players join and leave', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			assert.deepEqual([...lobbyOf().players.keys()], [host.id, guest.id]);
			await run(guest, '/royale leave');
			assert.deepEqual([...lobbyOf().players.keys()], [host.id]);
			// can rejoin
			await run(guest, '/royale join');
			assert(lobbyOf().has(guest));
		});

		it('should not let a player join twice', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			assert.equal(await run(guest, '/royale join'), false);
			assert(lastError(guest).includes('Ya estás en el lobby'), lastError(guest));
			assert.equal(await run(host, '/royale join'), false);
			assert.equal(lobbyOf().players.size, 2);
		});

		it('should not let someone who is not in the lobby leave', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			assert.equal(await run(guest, '/royale leave'), false);
			assert(lastError(guest).includes('No estás en el lobby'), lastError(guest));
		});

		it('should hold at most 8 players', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new');
			for (let i = 2; i <= 8; i++) {
				const guest = makePlayer(`Royale Guest ${i}`);
				assert.notEqual(await run(guest, '/royale join'), false);
			}
			assert.equal(lobbyOf().players.size, 8);
			const extra = makePlayer('Royale Extra');
			assert.equal(await run(extra, '/royale join'), false);
			assert(lastError(extra).includes('lleno'), lastError(extra));
			assert.equal(lobbyOf().players.size, 8);
			assert(!lobbyOf().has(extra));
			// a free place opens when someone leaves
			await run(users[3], '/royale leave');
			assert.notEqual(await run(extra, '/royale join'), false);
			assert.equal(lobbyOf().players.size, 8);
		});

		it('should let only the host kick, change rules and start', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			const guest2 = makePlayer('Royale Guest Two');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			await run(guest2, '/royale join');
			for (const command of ['kick Royale Guest Two', 'rules Royale Unique Species', 'start']) {
				assert.equal(await run(guest, `/royale ${command}`), false, command);
				assert(lastError(guest).includes('Solo el anfitrión'), `${command}: ${lastError(guest)}`);
			}
			assert.equal(lobbyOf().players.size, 3);
			assert.equal(lobbyOf().code, 'gen9randomroyale');
		});

		it('should let the host kick players', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			assert.equal(await run(host, '/royale kick Nobody Here'), false);
			assert(lastError(host).includes('no está en el lobby'), lastError(host));
			assert.equal(await run(host, '/royale kick Royale Host'), false);
			assert(lastError(host).includes('No puedes expulsarte'), lastError(host));
			assert.notEqual(await run(host, '/royale kick royaleguest'), false);
			assert(!lobbyOf().has(guest));
			assert.equal(lobbyOf().host, host.id);
		});

		it('should pass the host to the next player when the host leaves', async () => {
			const host = makePlayer('Royale Host');
			const second = makePlayer('Royale Second');
			const third = makePlayer('Royale Third');
			await run(host, '/royale new');
			await run(second, '/royale join');
			await run(third, '/royale join');
			await run(host, '/royale leave');
			const lobby = lobbyOf();
			assert(lobby);
			assert.equal(lobby.host, second.id);
			assert.deepEqual([...lobby.players.keys()], [second.id, third.id]);
			// the new host has the host powers
			assert.notEqual(await run(second, '/royale kick Royale Third'), false);
			// the old host does not
			assert.equal(await run(host, '/royale kick Royale Second'), false);
		});

		it('should close the lobby when the last player leaves', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new');
			const lobby = lobbyOf();
			await run(host, '/royale leave');
			assert.equal(lobbyOf(), undefined);
			assert(lobby.closed);
			assert.equal(lobby.idleTimer, null);
			// and a new one can be created
			assert.notEqual(await run(host, '/royale new'), false);
			assert.notEqual(lobbyOf(), lobby);
		});

		it('should drop players that disconnect, and move the host if needed', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			host.disconnectAll();
			const lobby = lobbyOf();
			assert(lobby);
			assert.equal(lobby.host, guest.id);
			assert.deepEqual([...lobby.players.keys()], [guest.id]);
		});

		it('should drop players that rename', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			Chat.runHandlers('onRename', guest, guest.id, toID('Royale Newname'));
			assert(!lobbyOf().has('royaleguest'));
			// a change of capitalization is not a rename
			Chat.runHandlers('onRename', host, host.id, host.id);
			assert(lobbyOf().has(host));
		});

		it('should follow the room when it is renamed and close when it is destroyed', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new');
			const lobby = lobbyOf();
			Chat.runHandlers('onRenameRoom', 'royaletest', 'royaletest2', room);
			assert.equal(lobbyOf('royaletest'), undefined);
			assert.equal(lobbyOf('royaletest2'), lobby);
			Chat.runHandlers('onRoomDestroy', 'royaletest2');
			assert(lobby.closed);
			assert.equal(lobbyOf('royaletest2'), undefined);
		});

		it('should close after 30 minutes without activity', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new');
			const lobby = lobbyOf();
			assert.equal(royale.LOBBY_IDLE_MS, 30 * 60 * 1000);
			assert(lobby.idleTimer);
			const oldTimer = lobby.idleTimer;
			// activity restarts the countdown
			await run(makePlayer('Royale Guest'), '/royale join');
			assert.notEqual(lobby.idleTimer, oldTimer);
			lobby.expire();
			assert(lobby.closed);
			assert.equal(lobby.idleTimer, null);
			assert.equal(lobbyOf(), undefined);
			// closing twice is harmless
			lobby.expire();
		});

		it('should show the code and the rules to the players', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new Royale Unique Species');
			await run(host, '/royale code');
			assert(host.received.join('\n').includes(Utils.escapeHTML(lobbyOf().code)), host.received.join('\n'));
			await run(host, '/royale rules');
			assert(host.received.join('\n').includes('Especies únicas'), host.received.join('\n'));
		});
	});

	describe('start', () => {
		it('should need at least 2 players', async () => {
			const host = makePlayer('Royale Host');
			await run(host, '/royale new');
			assert.equal(await run(host, '/royale start'), false);
			assert(lastError(host).includes('al menos 2 jugadores'), lastError(host));
			assert(lobbyOf(), 'the lobby stays open');
		});

		it('should set Player Count to the number of players for 2 to 8 players', async () => {
			const created = [];
			const restore = stubCreateBattle(() => ({ roomid: 'battle-gen9randomroyale-90000' }), created);
			try {
				const host = makePlayer('Royale Host');
				for (let count = 2; count <= 8; count++) {
					if (count === 2) {
						await run(host, '/royale new Royale Unique Species, !!Player Count = 8');
					} else {
						await run(host, '/royale new Royale Unique Species');
					}
					for (let i = 2; i <= count; i++) await run(makePlayer(`Royale Guest ${count} ${i}`), '/royale join');
					assert.equal(lobbyOf().players.size, count);
					assert.notEqual(await run(host, '/royale start'), false);
					assert.equal(created.length, count - 1);
					const options = created[count - 2];
					assert.equal(options.players.length, count);
					assert.equal(options.rated, false);
					assert.deepEqual(options.players.map(p => p.user.id), [host.id, ...users.slice(1).map(u => u.id)].slice(0, count));
					const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(options.format));
					assert.equal(ruleTable.valueRules.get('playercount'), `${count}`);
					assert(ruleTable.has('royaleuniquespecies'));
					assert.equal(options.format.split(/player count/i).length, count === 4 ? 1 : 2);
					assert.equal(lobbyOf(), undefined, 'the lobby closes after starting');
					for (const user of users.slice(1)) destroyUser(user);
					users = [host];
				}
			} finally {
				restore();
			}
		});

		it('should not start twice', async () => {
			const created = [];
			const restore = stubCreateBattle(() => ({ roomid: 'battle-gen9randomroyale-90000' }), created);
			try {
				const host = makePlayer('Royale Host');
				await run(host, '/royale new');
				await run(makePlayer('Royale Guest'), '/royale join');
				const lobby = lobbyOf();
				assert.notEqual(await run(host, '/royale start'), false);
				assert.equal(await run(host, '/royale start'), false);
				assert(lastError(host).includes('No hay ningún lobby'), lastError(host));
				assert.equal(created.length, 1);
				// a handle to the old lobby cannot start it again either
				assert.throws(() => lobby.start(host), /cerrado/);
				assert.equal(created.length, 1);
			} finally {
				restore();
			}
		});

		it('should keep the lobby if the battle cannot be created', async () => {
			let behaviour = () => null; // lockdown
			const restore = stubCreateBattle(() => behaviour());
			try {
				const host = makePlayer('Royale Host');
				await run(host, '/royale new');
				await run(makePlayer('Royale Guest'), '/royale join');
				assert.equal(await run(host, '/royale start'), false);
				assert(lobbyOf());
				assert.equal(lobbyOf().starting, false);
				behaviour = () => {
					throw new Error('boom');
				};
				assert.equal(await run(host, '/royale start'), false);
				assert(lastError(host).includes('boom'), lastError(host));
				assert(lobbyOf());
				assert.equal(lobbyOf().starting, false);
			} finally {
				restore();
			}
		});

		it('should leave out players that went offline before the start', async () => {
			const created = [];
			const restore = stubCreateBattle(() => ({ roomid: 'battle-gen9randomroyale-90000' }), created);
			try {
				const host = makePlayer('Royale Host');
				await run(host, '/royale new');
				const guests = [2, 3, 4].map(i => makePlayer(`Royale Guest ${i}`));
				for (const guest of guests) await run(guest, '/royale join');
				// a rename without going through the handler (e.g. a forced rename) also counts as offline
				guests[0].forceRename('Royale Renamed', true);
				assert.deepEqual(lobbyOf().offlinePlayers(), ['royaleguest2']);
				// a disconnection is noticed right away
				guests[1].disconnectAll();
				assert(!lobbyOf().has('royaleguest3'));
				assert.notEqual(await run(host, '/royale start'), false);
				assert.deepEqual(created[0].players.map(p => p.user.id), [host.id, guests[2].id]);
				const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(created[0].format));
				assert.equal(ruleTable.valueRules.get('playercount'), '2');
			} finally {
				restore();
			}
		});

		it('should not start if too many players are offline', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			await run(host, '/royale new');
			await run(guest, '/royale join');
			guest.forceRename('Royale Renamed', true);
			assert.equal(await run(host, '/royale start'), false);
			assert(lastError(host).includes('al menos 2 jugadores'), lastError(host));
			assert.deepEqual([...lobbyOf().players.keys()], [host.id]);
		});
	});

	describe('real battles', () => {
		const wait = ms => new Promise(resolve => {
			setTimeout(resolve, ms);
		});

		/** Starts a battle through the lobby with `count` players and returns its room. */
		async function startRealBattle(count, rules = '') {
			const host = makePlayer(`Royale Host ${count}`);
			await run(host, `/royale new ${rules}`);
			for (let i = 2; i <= count; i++) assert(await run(makePlayer(`Royale Guest ${count} ${i}`), '/royale join'));
			assert.equal(lobbyOf().players.size, count);
			assert(await run(host, '/royale start'), host.received.join('\n'));
			assert.equal(lobbyOf(), undefined);
			const battleRoom = Rooms.get([...host.games][0]);
			assert(battleRoom, 'a battle room exists');
			return battleRoom;
		}

		for (const count of [2, 4, 8]) {
			it(`should create a real battle with ${count} players`, async () => {
				const battleRoom = await startRealBattle(count, 'Royale Unique Species');
				try {
					const battle = battleRoom.battle;
					assert(battle);
					assert.equal(battle.gameType, 'freeforall');
					assert.equal(battle.playerCap, count);
					assert.equal(battle.players.length, count);
					assert.deepEqual(battle.players.map(p => p.id), users.map(u => u.id));
					for (let num = 1; num <= count; num++) {
						const slot = `p${num}`;
						const player = battle.getPlayerBySlot(slot);
						assert.equal(player, battle.players[num - 1]);
						assert.equal(battle[slot], player);
						assert.equal(player.slot, slot);
						assert.equal(player.num, num);
						assert.equal(player.getUser(), users[num - 1]);
						assert(users[num - 1].games.has(battleRoom.roomid));
					}
					assert.equal(battle.getPlayerBySlot(`p${count + 1}`), null);
					assert.equal(battle.getPlayerBySlot('p9'), null);
					assert.equal(battleRoom.p1, users[0]);
					assert.equal(battleRoom[`p${count}`], users[count - 1]);
					assert.equal(Dex.formats.get(battleRoom.format).playerCount, count);
					// the simulator starts the battle with that many sides
					await wait(100);
					const log = battleRoom.log.log.join('\n');
					assert(log.includes(`|playercount|${count}`), log);
					for (let num = 1; num <= count; num++) {
						assert(log.includes(`|player|p${num}|${users[num - 1].name}|`), `p${num} should have joined: ${log}`);
					}
					assert(!log.includes(`|player|p${count + 1}|`), log);
					// every player got a team and a first request (random teams are generated for the Royale format)
					for (const [i, user] of users.entries()) {
						assert(user.received.some(line => line.includes('|request|')), `p${i + 1} should have a request`);
					}
				} finally {
					battleRoom.destroy();
				}
			});
		}

		it('should clear every slot when the battle is destroyed', async () => {
			const battleRoom = await startRealBattle(8);
			const battle = battleRoom.battle;
			battleRoom.destroy();
			for (let num = 1; num <= 8; num++) assert.equal(battle[`p${num}`], null);
			assert.deepEqual(battle.players, []);
		});

		describe('/addplayer', () => {
			let battleRoom, host;
			beforeEach(() => {
				host = makePlayer('Royale Host');
				// a challenge-style battle: two players, the rest have to be invited
				battleRoom = Rooms.createBattle({
					format: 'gen9randomroyale@@@!!Player Count = 8',
					players: [{ user: host }, { user: makePlayer('Royale Second') }],
					rated: false,
					delayedStart: 'multi',
				});
			});
			afterEach(() => {
				for (const user of users) {
					for (const challenge of [...Ladders.challenges.get(user.id) || []]) Ladders.challenges.remove(challenge);
				}
				battleRoom.destroy();
			});

			it('should have a slot for each of the 8 players', () => {
				const battle = battleRoom.battle;
				assert.equal(battle.playerCap, 8);
				assert.deepEqual(battle.players.map(p => p.slot), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
				assert.equal(battle.started, false);
			});

			it('should invite players into p5 to p8', async () => {
				const battle = battleRoom.battle;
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
				const invitee = makePlayer('Royale Invitee');
				for (const slot of ['p0', 'p9', 'p', 'x', '']) {
					assert.equal(await run(host, `/addplayer ${invitee.name}, ${slot}`, battleRoom), false, slot);
				}
				assert.equal(battleRoom.battle.players.filter(p => p.invite).length, 0);
			});

			it('should reject slots beyond the battle\'s player count', async () => {
				const small = Rooms.createBattle({
					format: 'gen9randomroyale',
					players: [{ user: host }, { user: users[1] }],
					rated: false,
					delayedStart: 'multi',
				});
				try {
					assert.equal(small.battle.playerCap, 4);
					const invitee = makePlayer('Royale Invitee');
					assert.equal(await run(host, `/addplayer ${invitee.name}, p5`, small), false);
					assert.equal(small.battle.getPlayerBySlot('p5'), null);
					assert(await run(host, `/addplayer ${invitee.name}, p4`, small), host.received.join('\n'));
					assert.equal(small.battle.p4.invite, invitee.id);
				} finally {
					small.destroy();
				}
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

				await run(host, '/royale new');
				assert.notEqual(await run(host, '/royale load fast'), false);
				assert.equal(lobbyOf().code, code);

				assert.notEqual(await run(host, '/royale deletepreset FAST'), false);
				assert.deepEqual(royale.presetStore.list(host.id), []);
				assert.equal(await run(host, '/royale deletepreset FAST'), false);
				assert.equal(await run(host, '/royale load fast'), false);
			});

			it('should save the rules of the lobby when no code is given', async () => {
				const host = makePlayer('Royale Host');
				await run(host, '/royale new Royale Unique Species');
				await run(host, '/royale save Current');
				assert.equal(royale.presetStore.get(host.id, 'current').code, lobbyOf().code);
				const guest = makePlayer('Royale Guest');
				await run(guest, '/royale join');
				assert.equal(await run(guest, '/royale save Nope'), false);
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

			it('should only apply a loaded preset for the host', async () => {
				const host = makePlayer('Royale Host');
				const guest = makePlayer('Royale Guest');
				await run(guest, '/royale save Mine, Royale Unique Species');
				await run(host, '/royale new');
				await run(guest, '/royale join');
				// the guest is not the host: the preset is only shown
				assert.notEqual(await run(guest, '/royale load Mine'), false);
				assert.equal(lobbyOf().code, 'gen9randomroyale');
				assert(guest.received.join('\n').includes('Royale Unique Species'), guest.received.join('\n'));
			});
		});
	});

	describe('page', () => {
		it('should render the lobby status', async () => {
			const host = makePlayer('Royale Host');
			const guest = makePlayer('Royale Guest');
			assert(royale.renderLobbyPage(room, null, host).includes('No hay ningún lobby'));

			await run(host, '/royale new Royale Unique Species');
			await run(guest, '/royale join');
			const lobby = lobbyOf();

			const hostHtml = royale.renderLobbyPage(room, lobby, host);
			assert(hostHtml.includes('Anfitrión'), hostHtml);
			assert(hostHtml.includes('Royale Host'), hostHtml);
			assert(hostHtml.includes('Royale Guest'), hostHtml);
			assert(hostHtml.includes('Jugadores (2/8)'), hostHtml);
			assert(hostHtml.includes('Especies únicas'), hostHtml);
			assert(hostHtml.includes(Utils.escapeHTML(lobby.code)), hostHtml);
			assert(hostHtml.includes('/royale start'), hostHtml);
			assert(hostHtml.includes('/royale kick royaleguest'), hostHtml);
			assert(hostHtml.includes(`/msgroom ${room.roomid},/royale start`), hostHtml);

			const guestHtml = royale.renderLobbyPage(room, lobby, guest);
			assert(guestHtml.includes('/royale leave'), guestHtml);
			assert(!guestHtml.includes('/royale start'), guestHtml);
			assert(!guestHtml.includes('/royale kick'), guestHtml);

			const outsider = makePlayer('Royale Outsider');
			const outsiderHtml = royale.renderLobbyPage(room, lobby, outsider);
			assert(outsiderHtml.includes('/royale join'), outsiderHtml);
			assert(!outsiderHtml.includes('/royale leave'), outsiderHtml);
		});

		it('should expose the page handler', () => {
			assert.equal(typeof royale.pages.royale, 'function');
		});
	});
});
