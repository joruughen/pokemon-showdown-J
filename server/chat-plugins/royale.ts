/**
 * Random Royale lobby.
 *
 * Royale: lobby plugin for `[Gen 9] Random Royale` (`gen9randomroyale`), a free-for-all random
 * format with 2 to 8 players. A chat room can hold one lobby. Players join the lobby, the host
 * picks the rules (a shareable `gen9randomroyale@@@...` code), and `/royale start` creates the
 * battle with `Player Count` set to the number of players in the lobby.
 *
 * Commands (the API used by the client panel): see docs/royale/CONTRACT.md, section 6.
 * User-facing text is in Spanish.
 *
 * Presets (saved rule codes) are stored per user in `config/chat-plugins/royale-presets.json`.
 */
import { FS, Utils } from '../../lib';
import { MAX_BATTLE_PLAYERS } from '../room-battle';

export const ROYALE_FORMAT = 'gen9randomroyale';
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = MAX_BATTLE_PLAYERS;
export const MAX_PRESETS = 20;
export const MAX_PRESET_NAME_LENGTH = 30;
export const MAX_CODE_LENGTH = 2000;
/** A lobby with no activity for this long is closed. */
export const LOBBY_IDLE_MS = 30 * 60 * 1000;
export const PRESETS_PATH = 'config/chat-plugins/royale-presets.json';

/** Ids of the rules the Royale format defines (plus `Player Count`, which the lobby manages). */
const ROYALE_RULE_IDS = new Set([
	'playercount', 'royaleeras', 'royaleeraweights', 'royalegimmicks', 'royaleminmega', 'royaleminz',
	'royalemindynamax', 'royalemintera', 'royaleeratraits', 'royaleuniquespecies', 'royaleharassmod',
	'royalerevengemod', 'royalebountymod', 'royalecloserangemod', 'royalestorm',
]);

const GIMMICK_NAMES: { [id: string]: string } = {
	mega: 'Megaevolución',
	z: 'Movimientos Z',
	dynamax: 'Dynamax',
	tera: 'Teracristalización',
};

const SWITCH_RULE_LABELS: [id: string, label: string][] = [
	['royaleeratraits', 'Rasgos de era (cada Pokémon conserva los tipos y estadísticas de su generación)'],
	['royaleuniquespecies', 'Especies únicas (ninguna especie se repite en toda la batalla)'],
	['royaleharassmod', 'Acoso (menos daño cuando varios jugadores atacan al mismo Pokémon)'],
	['royalerevengemod', 'Venganza (+25 % de daño contra quien te dañó)'],
	['royalebountymod', 'Remate (curas 1/4 de tu vida al debilitar a un rival)'],
	['royalecloserangemod', 'Alcance cercano (los ataques de área solo golpean columnas contiguas)'],
];

/*********************************************************
 * Rules
 *********************************************************/

export interface ParsedRules {
	/** Validated, normalized code. `gen9randomroyale` when there are no custom rules. */
	code: string;
	/** `Player Count` entries are dropped (the lobby sets it when the battle starts); this is the value that was dropped. */
	ignoredPlayerCount: number | null;
}

/**
 * Parses what a user typed after `/royale new`, `/royale rules` or `/royale save`.
 * Accepts either a full code (`gen9randomroyale@@@rule, rule`) or bare rules (`rule, rule`).
 * Throws `Chat.ErrorMessage` (in Spanish) if the rules are not valid.
 */
export function parseRules(input: string): ParsedRules {
	input = input.replace(/[\r\n]+/g, ' ').trim();
	if (input.length > MAX_CODE_LENGTH) {
		throw new Chat.ErrorMessage(`El código es demasiado largo (máximo ${MAX_CODE_LENGTH} caracteres).`);
	}

	let rulesPart = input;
	if (input.includes('@@@')) {
		const [formatPart, ...rest] = input.split('@@@');
		if (toID(formatPart) !== ROYALE_FORMAT) {
			throw new Chat.ErrorMessage(`El código debe empezar por ${ROYALE_FORMAT}@@@ (o puedes escribir solo las reglas).`);
		}
		rulesPart = rest.join('@@@');
	} else if (toID(input) === ROYALE_FORMAT) {
		rulesPart = '';
	}

	let ignoredPlayerCount: number | null = null;
	const rules: string[] = [];
	for (const entry of rulesPart.split(',')) {
		const rule = entry.trim();
		if (!rule) continue;
		const [name, value] = Utils.splitFirst(rule, '=');
		if (toID(name) === 'playercount') {
			const count = /^\s*\d+\s*$/.test(value) ? parseInt(value) : NaN;
			if (!(count >= MIN_PLAYERS && count <= MAX_PLAYERS)) {
				throw new Chat.ErrorMessage(`Player Count debe ser un número entre ${MIN_PLAYERS} y ${MAX_PLAYERS}.`);
			}
			ignoredPlayerCount = count;
			continue;
		}
		rules.push(rule);
	}

	const candidate = rules.length ? `${ROYALE_FORMAT}@@@${rules.join(',')}` : ROYALE_FORMAT;
	let code: string;
	try {
		code = Dex.formats.validate(candidate);
	} catch (err: any) {
		throw new Chat.ErrorMessage(`Reglas inválidas: ${err.message}`);
	}
	return { code, ignoredPlayerCount };
}

/** The custom rules (after `@@@`) of a code, as a list. */
function customRules(code: string): string[] {
	const rulesPart = Utils.splitFirst(code, '@@@')[1];
	return rulesPart.split(',').map(rule => rule.trim()).filter(Boolean);
}

/** The number of players the format has when no `Player Count` rule is given. */
function defaultPlayerCount(): number {
	const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(ROYALE_FORMAT));
	return parseInt(ruleTable.valueRules.get('playercount') || '') || 4;
}

/**
 * The format string the battle is created with: the lobby's rules with `Player Count`
 * set to `playerCount` (replacing any `Player Count` entry the rules had).
 */
export function buildBattleCode(code: string, playerCount: number): string {
	if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
		throw new RangeError(`Invalid player count ${playerCount}`);
	}
	const rules = customRules(code).filter(rule => toID(Utils.splitFirst(rule, '=')[0]) !== 'playercount');
	// `!!Player Count = N` is rejected as redundant when N is already the format's default
	if (playerCount !== defaultPlayerCount()) rules.push(`!!Player Count = ${playerCount}`);
	return Dex.formats.validate(rules.length ? `${ROYALE_FORMAT}@@@${rules.join(',')}` : ROYALE_FORMAT);
}

/** The rules of a (validated) code as a list of readable Spanish lines. */
export function describeRules(code: string): string[] {
	const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(code, true));
	const value = (id: string) => ruleTable.valueRules.get(id);
	const lines: string[] = [];

	lines.push(`Jugadores: de ${MIN_PLAYERS} a ${MAX_PLAYERS} (se fija al empezar según los jugadores del lobby)`);
	lines.push(`Eras: ${(value('royaleeras') || '5/6/7/8/9').split('/').join(', ')}`);
	lines.push(`Reparto de eras: ${value('royaleeraweights') === 'species' ?
		'proporcional al número de sets de cada era' : 'igual para todas las eras'}`);

	const gimmicks = value('royalegimmicks') || 'mega/z/dynamax/tera';
	lines.push(`Mecánicas: ${gimmicks === 'none' ?
		'ninguna' : gimmicks.split('/').map(id => GIMMICK_NAMES[id] || id).join(', ')}`);
	for (const [id, ruleId] of [
		['mega', 'royaleminmega'], ['z', 'royaleminz'], ['dynamax', 'royalemindynamax'], ['tera', 'royalemintera'],
	]) {
		const min = parseInt(value(ruleId) || '');
		if (min > 0) lines.push(`Mínimo de Pokémon con ${GIMMICK_NAMES[id]} por equipo: ${min}`);
	}

	for (const [id, label] of SWITCH_RULE_LABELS) {
		lines.push(`${label}: ${ruleTable.has(id) ? 'sí' : 'no'}`);
	}
	const storm = parseInt(value('royalestorm') || '') || 0;
	lines.push(`Tormenta: ${storm > 0 ? `desde el turno ${storm}` : 'desactivada'}`);

	for (const rule of customRules(code)) {
		if (!ROYALE_RULE_IDS.has(toID(Utils.splitFirst(rule, '=')[0]))) lines.push(`Regla adicional: ${rule}`);
	}
	return lines;
}

/*********************************************************
 * Presets
 *********************************************************/

export interface RoyalePreset {
	name: string;
	code: string;
}

/** Where presets are persisted. Replaceable so tests don't touch the disk. */
export interface PresetStorage {
	read(): string | null;
	write(json: string): void;
}

const fileStorage: PresetStorage = {
	read: () => FS(PRESETS_PATH).readIfExistsSync() || null,
	write: json => FS(PRESETS_PATH).writeUpdate(() => json),
};

/** Saved rule codes, per user id. */
export class RoyalePresetStore {
	/** userid -> (preset id -> preset). Maps, because user-chosen keys must not hit `Object.prototype`. */
	readonly users = new Map<string, Map<string, RoyalePreset>>();
	readonly storage: PresetStorage;
	constructor(storage: PresetStorage = fileStorage) {
		this.storage = storage;
		this.load();
	}
	load() {
		this.users.clear();
		let data: any;
		try {
			data = JSON.parse(this.storage.read() || '{}');
		} catch {
			return;
		}
		if (!data || typeof data !== 'object') return;
		for (const userid of Object.keys(data)) {
			const presets = new Map<string, RoyalePreset>();
			for (const presetid of Object.keys(data[userid] || {})) {
				const { name, code } = data[userid][presetid] || {};
				if (typeof name === 'string' && typeof code === 'string') presets.set(presetid, { name, code });
			}
			if (presets.size) this.users.set(userid, presets);
		}
	}
	save() {
		const data: { [userid: string]: { [presetid: string]: RoyalePreset } } = Object.create(null);
		for (const [userid, presets] of this.users) {
			data[userid] = Object.create(null);
			for (const [presetid, preset] of presets) data[userid][presetid] = preset;
		}
		this.storage.write(JSON.stringify(data));
	}
	/** The id a preset is stored under; throws if the name is not usable. */
	static presetId(name: string) {
		name = name.trim();
		if (!name) throw new Chat.ErrorMessage(`Escribe un nombre para el preset.`);
		if (name.length > MAX_PRESET_NAME_LENGTH) {
			throw new Chat.ErrorMessage(`El nombre del preset puede tener como máximo ${MAX_PRESET_NAME_LENGTH} caracteres.`);
		}
		const id = toID(name);
		if (!id) throw new Chat.ErrorMessage(`El nombre del preset debe tener letras o números.`);
		return id;
	}
	list(userid: string): RoyalePreset[] {
		return [...this.users.get(userid)?.values() || []];
	}
	get(userid: string, name: string): RoyalePreset | null {
		return this.users.get(userid)?.get(toID(name)) || null;
	}
	/** Saves (or overwrites) a preset. `code` must already be validated. */
	set(userid: string, name: string, code: string): 'created' | 'updated' {
		name = name.trim().replace(/\s+/g, ' ');
		const presetid = RoyalePresetStore.presetId(name);
		let presets = this.users.get(userid);
		const existed = !!presets?.has(presetid);
		if (!existed && (presets?.size || 0) >= MAX_PRESETS) {
			throw new Chat.ErrorMessage(`Ya tienes ${MAX_PRESETS} presets, que es el máximo. Borra alguno con /royale deletepreset.`);
		}
		if (!presets) {
			presets = new Map();
			this.users.set(userid, presets);
		}
		presets.set(presetid, { name, code });
		this.save();
		return existed ? 'updated' : 'created';
	}
	delete(userid: string, name: string): boolean {
		const presets = this.users.get(userid);
		const deleted = !!presets?.delete(toID(name));
		if (!deleted) return false;
		if (!presets!.size) this.users.delete(userid);
		this.save();
		return true;
	}
}

export const presetStore = new RoyalePresetStore();

/*********************************************************
 * Lobby
 *********************************************************/

/** One lobby per chat room. */
export const lobbies = new Map<RoomID, RoyaleLobby>();

export class RoyaleLobby {
	roomid: RoomID;
	host: ID;
	/** userid -> last known name, in the order players joined. Always includes the host. */
	readonly players = new Map<ID, string>();
	code: string;
	readonly createdAt = Date.now();
	lastActivity = Date.now();
	idleTimer: NodeJS.Timeout | null = null;
	closed = false;
	starting = false;
	constructor(room: Room, host: User, code: string) {
		this.roomid = room.roomid;
		this.host = host.id;
		this.code = code;
		this.players.set(host.id, host.name);
		this.touch();
	}

	/** Marks the lobby as active and restarts the idle countdown. */
	touch() {
		this.lastActivity = Date.now();
		if (this.idleTimer) clearTimeout(this.idleTimer);
		this.idleTimer = setTimeout(() => this.expire(), LOBBY_IDLE_MS);
	}
	expire() {
		this.close(`El lobby de Random Royale se cerró por inactividad (${LOBBY_IDLE_MS / 60000} minutos sin actividad).`);
	}
	close(message?: string) {
		if (this.closed) return;
		this.closed = true;
		if (this.idleTimer) clearTimeout(this.idleTimer);
		this.idleTimer = null;
		if (lobbies.get(this.roomid) === this) lobbies.delete(this.roomid);
		if (message) this.announce(message);
		this.refreshPages();
	}

	/** Current name of a player (they may have changed capitalization). */
	nameOf(id: ID) {
		return Users.getExact(id)?.name || this.players.get(id) || id;
	}
	get hostName() {
		return this.nameOf(this.host);
	}
	has(user: User | ID) {
		return this.players.has(typeof user === 'string' ? user : user.id);
	}

	announce(text: string) {
		this.announceHTML(Utils.escapeHTML(text));
	}
	announceHTML(html: string) {
		Rooms.get(this.roomid)?.add(`|html|<div class="infobox">${html}</div>`).update();
	}
	refreshPages() {
		Chat.refreshPageFor(`royale-${this.roomid}`, this.roomid);
	}

	private assertOpen() {
		if (this.closed) throw new Chat.ErrorMessage(`Este lobby ya está cerrado.`);
		if (this.starting) throw new Chat.ErrorMessage(`La batalla se está creando.`);
	}
	private assertHost(user: User) {
		this.assertOpen();
		if (user.id !== this.host) {
			throw new Chat.ErrorMessage(`Solo el anfitrión (${this.hostName}) puede hacer eso.`);
		}
	}

	join(user: User) {
		this.assertOpen();
		if (this.has(user)) throw new Chat.ErrorMessage(`Ya estás en el lobby.`);
		if (this.players.size >= MAX_PLAYERS) {
			throw new Chat.ErrorMessage(`El lobby está lleno (${MAX_PLAYERS}/${MAX_PLAYERS}).`);
		}
		this.players.set(user.id, user.name);
		this.touch();
		this.announce(`${user.name} se unió al lobby (${this.players.size}/${MAX_PLAYERS}).`);
		this.refreshPages();
	}

	leave(user: User) {
		this.assertOpen();
		if (!this.has(user)) throw new Chat.ErrorMessage(`No estás en el lobby.`);
		this.removePlayer(user.id, 'salió del lobby');
	}

	kick(by: User, target: string) {
		this.assertHost(by);
		const targetId = toID(target);
		if (!targetId) throw new Chat.ErrorMessage(`Uso: /royale kick [usuario]`);
		if (!this.players.has(targetId)) throw new Chat.ErrorMessage(`${target.trim()} no está en el lobby.`);
		if (targetId === this.host) {
			throw new Chat.ErrorMessage(`No puedes expulsarte a ti mismo. Usa /royale leave para salir.`);
		}
		this.removePlayer(targetId, `fue expulsado del lobby por ${by.name}`);
	}

	setRules(by: User, input: string) {
		this.assertHost(by);
		const parsed = parseRules(input);
		this.code = parsed.code;
		this.touch();
		this.announce(`${by.name} cambió las reglas del lobby.`);
		this.refreshPages();
		return parsed;
	}

	/**
	 * Removes a player. If it was the host, the host passes to the player who has been in the lobby the
	 * longest; if nobody is left, the lobby closes.
	 */
	removePlayer(id: ID, what: string) {
		const name = this.nameOf(id);
		if (!this.players.delete(id)) return;
		if (!this.players.size) {
			this.close(`${name} ${what}. El lobby se cerró porque no quedan jugadores.`);
			return;
		}
		if (id === this.host) {
			this.host = this.players.keys().next().value!;
			this.announce(`${name} ${what}. ${this.hostName} es ahora el anfitrión.`);
		} else {
			this.announce(`${name} ${what}.`);
		}
		this.touch();
		this.refreshPages();
	}

	/** Players that went offline (or changed name) since they joined. */
	offlinePlayers(): ID[] {
		return [...this.players.keys()].filter(id => !Users.getExact(id)?.connected);
	}

	/**
	 * Creates the battle. Only the host, with 2 to 8 connected players. The lobby closes when the battle
	 * is created; if something fails the lobby stays open.
	 */
	start(by: User) {
		this.assertHost(by);
		for (const id of this.offlinePlayers()) {
			this.removePlayer(id, 'ya no está conectado y salió del lobby');
		}
		if (this.closed) throw new Chat.ErrorMessage(`Este lobby ya está cerrado.`);
		if (this.players.size < MIN_PLAYERS) {
			throw new Chat.ErrorMessage(`Se necesitan al menos ${MIN_PLAYERS} jugadores conectados para empezar (ahora hay ${this.players.size}).`);
		}

		const users = [...this.players.keys()].map(id => Users.getExact(id)!);
		const format = buildBattleCode(this.code, users.length);
		this.starting = true;
		let battleRoom;
		try {
			battleRoom = Rooms.createBattle({ format, players: users.map(user => ({ user })), rated: false });
		} catch (err: any) {
			this.starting = false;
			throw new Chat.ErrorMessage(`No se pudo crear la batalla: ${err.message}`);
		}
		if (!battleRoom) {
			// lockdown: createBattle already told the players
			this.starting = false;
			throw new Chat.ErrorMessage(`No se pudo crear la batalla ahora mismo (el servidor se está reiniciando).`);
		}
		this.close();
		this.announceHTML(
			Utils.html`${by.name} inició la batalla de Random Royale con ${users.length} jugadores: ${users.map(u => u.name).join(', ')}. ` +
			`<a href="/${battleRoom.roomid}" class="ilink"><strong>Entrar a la batalla</strong></a>`
		);
		return battleRoom;
	}

	/** Plain summary, for `/royale` with no arguments. */
	summaryHTML() {
		const names = [...this.players.keys()].map(id => (
			Utils.html`${this.nameOf(id)}${id === this.host ? ' (anfitrión)' : ''}`
		));
		return Utils.html`<strong>Lobby de Random Royale</strong> &mdash; anfitrión: ${this.hostName}<br />` +
			`<strong>Jugadores (${this.players.size}/${MAX_PLAYERS}):</strong> ${names.join(', ')}<br />` +
			`<button class="button" name="send" value="/royale join">Unirme</button> ` +
			`<button class="button" name="send" value="/royale leave">Salir</button> ` +
			`<button class="button" name="send" value="/join view-royale-${this.roomid}">Abrir panel</button>`;
	}
}

/** Drops a user from every lobby they are in (they went offline or changed name). */
function removeFromLobbies(id: ID, what: string) {
	for (const lobby of [...lobbies.values()]) {
		if (lobby.has(id)) lobby.removePlayer(id, what);
	}
}

/*********************************************************
 * Page
 *********************************************************/

/**
 * Buttons on a page can't send room commands directly (the page is not the room),
 * so they go through `/msgroom`.
 */
function pageCommand(roomid: RoomID, command: string) {
	return `/msgroom ${roomid},/royale ${command}`;
}

export function renderLobbyPage(room: Room, lobby: RoyaleLobby | null, user: User): string {
	let buf = `<div class="pad">`;
	buf += `<button class="button" style="float: right" name="send" value="/join view-royale-${room.roomid}">` +
		`<i class="fa fa-refresh"></i> Actualizar</button>`;
	buf += `<h2>Random Royale</h2>`;
	if (!lobby) {
		buf += Utils.html`<p>No hay ningún lobby abierto en <strong>${room.title}</strong>.</p>`;
		buf += `<button class="button" name="send" value="${pageCommand(room.roomid, 'new')}">Crear lobby</button>`;
		return buf + `</div>`;
	}

	const isHost = lobby.host === user.id;
	const joined = lobby.has(user);
	buf += Utils.html`<p><strong>Anfitrión:</strong> ${lobby.hostName}</p>`;
	buf += `<p><strong>Jugadores (${lobby.players.size}/${MAX_PLAYERS}):</strong></p><ol>`;
	for (const id of lobby.players.keys()) {
		buf += Utils.html`<li>${lobby.nameOf(id)}${id === lobby.host ? ' (anfitrión)' : ''}`;
		if (isHost && id !== lobby.host) {
			buf += ` <button class="button" name="send" value="${pageCommand(room.roomid, `kick ${id}`)}">Expulsar</button>`;
		}
		buf += `</li>`;
	}
	buf += `</ol><p>`;
	if (!joined) {
		buf += lobby.players.size >= MAX_PLAYERS ?
			`<button class="button disabled" disabled>Lobby lleno</button> ` :
			`<button class="button" name="send" value="${pageCommand(room.roomid, 'join')}">Unirme</button> `;
	} else {
		buf += `<button class="button" name="send" value="${pageCommand(room.roomid, 'leave')}">Salir</button> `;
	}
	if (isHost) {
		buf += lobby.players.size >= MIN_PLAYERS ?
			`<button class="button" name="send" value="${pageCommand(room.roomid, 'start')}"><strong>Iniciar batalla</strong></button>` :
			`<button class="button disabled" disabled>Iniciar batalla (mínimo ${MIN_PLAYERS} jugadores)</button>`;
	}
	buf += `</p>`;

	buf += `<h3>Reglas</h3><ul>`;
	for (const line of describeRules(lobby.code)) buf += Utils.html`<li>${line}</li>`;
	buf += `</ul>`;
	buf += Utils.html`<p><strong>Código:</strong> <code>${lobby.code}</code></p>`;
	if (isHost) {
		buf += `<form data-submitsend="${pageCommand(room.roomid, 'rules {code}')}">` +
			`<input name="code" class="textbox" size="60" placeholder="gen9randomroyale@@@..." /> ` +
			`<button class="button" type="submit">Cambiar reglas</button></form>`;
	}
	buf += `<p><small>El número de jugadores se fija al empezar. El lobby se cierra tras ` +
		`${LOBBY_IDLE_MS / 60000} minutos sin actividad.</small></p>`;
	return buf + `</div>`;
}

export const pages: Chat.PageTable = {
	royale(args, user) {
		const room = this.requireRoom();
		this.title = `[Royale]`;
		if (!room.checkModjoin(user)) throw new Chat.ErrorMessage(`Acceso denegado.`);
		return renderLobbyPage(room, lobbies.get(room.roomid) || null, user);
	},
};

/*********************************************************
 * Commands
 *********************************************************/

function requireLobbyRoom(context: Chat.CommandContext) {
	const room = context.requireRoom();
	if (room.type !== 'chat') throw new Chat.ErrorMessage(`Random Royale solo funciona en salas de chat.`);
	return room;
}

function requireLobby(room: Room) {
	const lobby = lobbies.get(room.roomid);
	if (!lobby) throw new Chat.ErrorMessage(`No hay ningún lobby de Random Royale en esta sala. Crea uno con /royale new.`);
	return lobby;
}

function requireNamed(user: User) {
	if (!user.named) throw new Chat.ErrorMessage(`Elige un nombre de usuario antes de usar los presets.`);
}

export const commands: Chat.ChatCommands = {
	royale: {
		'': 'status',
		status(target, room, user) {
			room = requireLobbyRoom(this);
			const lobby = lobbies.get(room.roomid);
			if (!lobby) return this.parse('/help royale');
			this.sendReplyBox(lobby.summaryHTML());
		},

		new(target, room, user) {
			room = requireLobbyRoom(this);
			this.checkChat();
			const existing = lobbies.get(room.roomid);
			if (existing) {
				throw new Chat.ErrorMessage(`Ya hay un lobby de Random Royale en esta sala (anfitrión: ${existing.hostName}). Usa /royale join para entrar.`);
			}
			const { code, ignoredPlayerCount } = parseRules(target);
			const lobby = new RoyaleLobby(room, user, code);
			lobbies.set(room.roomid, lobby);
			lobby.announceHTML(
				Utils.html`${user.name} ha creado un lobby de Random Royale (de ${MIN_PLAYERS} a ${MAX_PLAYERS} jugadores). ` +
				`<button class="button" name="send" value="/royale join">Unirme</button> ` +
				`<button class="button" name="send" value="/join view-royale-${room.roomid}">Abrir panel</button>`
			);
			if (ignoredPlayerCount !== null) {
				this.sendReply(`Player Count se ignora: se fija al empezar según los jugadores del lobby.`);
			}
		},

		join(target, room, user) {
			room = requireLobbyRoom(this);
			this.checkChat();
			requireLobby(room).join(user);
		},

		leave(target, room, user) {
			room = requireLobbyRoom(this);
			requireLobby(room).leave(user);
		},

		kick(target, room, user) {
			room = requireLobbyRoom(this);
			requireLobby(room).kick(user, target);
		},

		rules(target, room, user) {
			room = requireLobbyRoom(this);
			const lobby = requireLobby(room);
			if (!target.trim()) {
				if (!this.runBroadcast()) return;
				return this.sendReplyBox(
					`<strong>Reglas del lobby</strong><ul>` +
					describeRules(lobby.code).map(line => Utils.html`<li>${line}</li>`).join('') +
					`</ul>`
				);
			}
			const { ignoredPlayerCount } = lobby.setRules(user, target);
			if (ignoredPlayerCount !== null) {
				this.sendReply(`Player Count se ignora: se fija al empezar según los jugadores del lobby.`);
			}
		},

		start(target, room, user) {
			room = requireLobbyRoom(this);
			requireLobby(room).start(user);
		},

		code(target, room, user) {
			room = requireLobbyRoom(this);
			const lobby = requireLobby(room);
			if (!this.runBroadcast()) return;
			this.sendReplyBox(Utils.html`<strong>Código:</strong> <code>${lobby.code}</code>`);
		},

		save(target, room, user) {
			requireNamed(user);
			const [rawName, rawCode] = Utils.splitFirst(target, ',').map(part => part.trim());
			if (!rawName) return this.parse('/help royale');
			let input = rawCode;
			if (!input) {
				const lobby = room && lobbies.get(room.roomid);
				if (lobby?.host !== user.id) throw new Chat.ErrorMessage(`Uso: /royale save [nombre], [código]`);
				input = lobby.code;
			}
			const { code } = parseRules(input);
			const name = rawName.replace(/\s+/g, ' ');
			const result = presetStore.set(user.id, name, code);
			this.sendReply(
				`Preset "${name}" ${result === 'created' ? 'guardado' : 'actualizado'} ` +
				`(${presetStore.list(user.id).length}/${MAX_PRESETS}).`
			);
		},

		load(target, room, user) {
			requireNamed(user);
			if (!target.trim()) return this.parse('/help royale');
			const preset = presetStore.get(user.id, target);
			if (!preset) {
				throw new Chat.ErrorMessage(`No tienes ningún preset llamado "${target.trim()}". Mira tu lista con /royale presets.`);
			}
			const lobby = room && lobbies.get(room.roomid);
			if (lobby?.host === user.id) {
				lobby.setRules(user, preset.code);
				return this.sendReply(`Preset "${preset.name}" cargado en el lobby.`);
			}
			this.sendReplyBox(
				Utils.html`<strong>${preset.name}:</strong> <code>${preset.code}</code><br />` +
				`Para usarlo: <code>/royale new ${Utils.escapeHTML(preset.code)}</code> o, siendo anfitrión, <code>/royale rules ...</code>`
			);
		},

		presets(target, room, user) {
			requireNamed(user);
			const presets = presetStore.list(user.id);
			if (!presets.length) {
				return this.sendReply(`No tienes presets guardados. Guarda uno con /royale save [nombre], [código].`);
			}
			let html = `<strong>Tus presets (${presets.length}/${MAX_PRESETS}):</strong><ul>`;
			for (const preset of presets) {
				html += Utils.html`<li><strong>${preset.name}</strong>: <code>${preset.code}</code> ` +
					Utils.html`<button class="button" name="send" value="/royale load ${preset.name}">Cargar</button></li>`;
			}
			this.sendReplyBox(html + `</ul>`);
		},

		deletepreset(target, room, user) {
			requireNamed(user);
			if (!target.trim()) return this.parse('/help royale');
			if (!presetStore.delete(user.id, target)) {
				throw new Chat.ErrorMessage(`No tienes ningún preset llamado "${target.trim()}".`);
			}
			this.sendReply(`Preset "${target.trim()}" borrado.`);
		},

		help(target, room, user) {
			return this.parse('/help royale');
		},
	},
	royalehelp: [
		`/royale new [código o reglas] - Crea un lobby de Random Royale en esta sala; quien lo crea es el anfitrión. Sin argumentos usa las reglas por defecto.`,
		`/royale join - Entra en el lobby (máximo ${MAX_PLAYERS} jugadores).`,
		`/royale leave - Sale del lobby. Si eres el anfitrión, el puesto pasa al siguiente jugador.`,
		`/royale kick [usuario] - El anfitrión expulsa a un jugador del lobby.`,
		`/royale rules [código o reglas] - El anfitrión cambia las reglas. Sin argumentos muestra las reglas actuales.`,
		`/royale start - El anfitrión inicia la batalla con 2 a ${MAX_PLAYERS} jugadores; Player Count se fija al número de jugadores unidos.`,
		`/royale code - Muestra el código compartible de las reglas.`,
		`/royale save [nombre], [código] - Guarda un preset de reglas (máximo ${MAX_PRESETS} por usuario). Sin código, guarda las reglas de tu lobby.`,
		`/royale load [nombre] - Carga un preset en tu lobby (o muestra su código).`,
		`/royale presets - Lista tus presets. /royale deletepreset [nombre] - Borra uno.`,
		`Un código tiene la forma <code>gen9randomroyale@@@!!Royale Eras = 7/8/9, Royale Unique Species, !Royale Bounty Mod</code>; también vale escribir solo las reglas.`,
	],
};

export const handlers: Chat.Handlers = {
	onDisconnect(user) {
		removeFromLobbies(user.id, 'se desconectó y salió del lobby');
	},
	onRename(user, oldID, newID) {
		if (oldID === newID) return;
		removeFromLobbies(oldID, 'cambió de nombre y salió del lobby');
	},
	onRenameRoom(oldID, newID) {
		const lobby = lobbies.get(oldID);
		if (!lobby) return;
		lobbies.delete(oldID);
		lobby.roomid = newID;
		lobbies.set(newID, lobby);
	},
	onRoomDestroy(roomid) {
		lobbies.get(roomid as RoomID)?.close();
	},
};

export function destroy() {
	for (const lobby of [...lobbies.values()]) lobby.close();
}
