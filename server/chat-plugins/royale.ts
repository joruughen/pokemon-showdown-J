/**
 * Random Royale.
 *
 * Royale: chat commands for `[Gen 9] Random Royale` (`gen9randomroyale`), a free-for-all random
 * format with 2 to 8 players. A battle starts as a challenge (`/challenge user, gen9randomroyale@@@...`)
 * with 8 slots; the challenger invites the others and `/royale start` starts it early with the players
 * who joined (`RoomBattle#royaleStartNow`, which sets `Player Count`).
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
export const PRESETS_PATH = 'config/chat-plugins/royale-presets.json';

/** Ids of the rules the Royale format defines (plus `Player Count`, set when the battle starts). */
const ROYALE_RULE_IDS = new Set([
	'playercount', 'royaleeras', 'royaleeraweights', 'royalegimmicks', 'royaleminmega', 'royaleminz',
	'royalemindynamax', 'royalemintera', 'royaleeratraits', 'royaleuniquespecies', 'royaleharassmod',
	'royalerevengemod', 'royalebountymod', 'royalecloserangemod', 'royalestorm', 'royaletrainers',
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
	['royaletrainers', 'Entrenadores (se ven los entrenadores de cada jugador; solo visual)'],
];

/*********************************************************
 * Rules
 *********************************************************/

export interface ParsedRules {
	/** Validated, normalized code. `gen9randomroyale` when there are no custom rules. */
	code: string;
	/** `Player Count` entries are dropped (it is set when the battle starts); this is the value that was dropped. */
	ignoredPlayerCount: number | null;
}

/**
 * Parses what a user typed after `/royale rules` or `/royale save`.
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

/** The rules of a (validated) code as a list of readable Spanish lines. */
export function describeRules(code: string): string[] {
	const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(code, true));
	const value = (id: string) => ruleTable.valueRules.get(id);
	const lines: string[] = [];

	lines.push(`Jugadores: hasta ${MAX_PLAYERS}; quien dirige la sala puede empezar con ${MIN_PLAYERS} o más`);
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
 * Commands
 *********************************************************/

function requireNamed(user: User) {
	if (!user.named) throw new Chat.ErrorMessage(`Elige un nombre de usuario antes de usar los presets.`);
}

function rulesHTML(code: string) {
	return `<strong>Reglas de Random Royale</strong><ul>` +
		describeRules(code).map(line => Utils.html`<li>${line}</li>`).join('') +
		Utils.html`</ul><strong>Código:</strong> <code>${code}</code>`;
}

export const commands: Chat.ChatCommands = {
	royale: {
		'': 'help',
		start(target, room, user) {
			const battle = room?.battle;
			if (!battle?.isRoyale) {
				throw new Chat.ErrorMessage(`Usa /royale start dentro de una batalla de Random Royale que no haya empezado.`);
			}
			const error = battle.royaleStartNow(user);
			if (error) throw new Chat.ErrorMessage(error);
		},

		setrules(target, room, user) {
			const battle = room?.battle;
			if (!battle?.isRoyale) {
				throw new Chat.ErrorMessage(`Usa /royale setrules dentro de una batalla de Random Royale que no haya empezado.`);
			}
			if (!target.trim()) return this.parse('/help royale');
			const { code } = parseRules(target);
			const error = battle.royaleSetRules(user, code);
			if (error) throw new Chat.ErrorMessage(error);
			room!.add(Utils.html`|raw|<div class="infobox"><strong>${user.name}</strong> cambió las reglas.<br />` +
				rulesHTML(code) + `</div>`).update();
		},

		rules(target, room, user) {
			let code: string;
			if (target.trim()) {
				code = parseRules(target).code;
			} else if (room?.battle?.isRoyale) {
				code = room.battle.format;
			} else {
				return this.parse('/help royale');
			}
			if (!this.runBroadcast()) return;
			this.sendReplyBox(rulesHTML(code));
		},

		save(target, room, user) {
			requireNamed(user);
			const [rawName, rawCode] = Utils.splitFirst(target, ',').map(part => part.trim());
			if (!rawName) return this.parse('/help royale');
			let input = rawCode;
			if (!input) {
				if (!room?.battle?.isRoyale) throw new Chat.ErrorMessage(`Uso: /royale save [nombre], [código]`);
				input = room.battle.format;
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
			this.sendReplyBox(
				Utils.html`<strong>${preset.name}:</strong> <code>${preset.code}</code><br />` +
				Utils.html`Para usarlo: <code>/challenge [usuario], ${preset.code}</code>`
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
		`Random Royale: reta a alguien con <code>/challenge [usuario], gen9randomroyale</code> (o con un código de reglas). ` +
		`La batalla tiene ${MAX_PLAYERS} puestos: invita al resto con «Add Player».`,
		`/royale start - Quien dirige la sala de espera (quien retó, o quien lo sustituyó al salir) empieza la batalla ya, con los ${MIN_PLAYERS} o más jugadores que hayan entrado.`,
		`/royale setrules [código] - Quien dirige la sala de espera cambia las reglas antes de empezar (también con el botón «⚙ Reglas»).`,
		`/royale rules [código] - Muestra las reglas de un código, o las de esta batalla.`,
		`/royale save [nombre], [código] - Guarda un preset de reglas (máximo ${MAX_PRESETS} por usuario). Sin código, guarda las reglas de esta batalla.`,
		`/royale load [nombre] - Muestra el código de un preset. /royale presets - Lista tus presets. /royale deletepreset [nombre] - Borra uno.`,
		`Un código tiene la forma <code>gen9randomroyale@@@!!Royale Eras = 7/8/9, Royale Unique Species, !Royale Bounty Mod</code>; también vale escribir solo las reglas.`,
	],
};
