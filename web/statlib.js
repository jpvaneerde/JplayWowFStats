// Turns an addon export into a simulator build, and simulator results into
// stat weights. No DOM and no engine here, so it can be tested with node.

// Rating points per 1%, as measured for WoW: Forever.
export const RATING = { hit: 10, crit: 14, haste: 10, expertise: 10, dodge: 12, parry: 15, block: 5 };

const RACE_FILES = {
  Human: 'human', Dwarf: 'dwarf', NightElf: 'night_elf', Gnome: 'gnome',
  Orc: 'orc', Scourge: 'undead', Tauren: 'tauren', Troll: 'troll',
};

// The play style for each tree; `rotations` in data/base/classes/*.toml.
const ROTATIONS = {
  warrior: { arms: 'arms_2h', fury: 'fury', protection: 'prot_shield' },
  paladin: { holy: 'holy_shock', protection: 'protection', retribution: 'retribution' },
  hunter: { beastmastery: 'beast_mastery', marksmanship: 'marksmanship', survival: 'survival' },
  rogue: { assassination: 'daggers', combat: 'combat_swords', subtlety: 'subtlety' },
  priest: { discipline: 'smite', holy: 'smite', shadow: 'shadow' },
  shaman: { elemental: 'elemental', enhancement: 'enhancement', restoration: 'restoration' },
  mage: { arcane: 'arcane', fire: 'fire', frost: 'frost' },
  warlock: { affliction: 'affliction_drain', demonology: 'demonology', destruction: 'destruction' },
  druid: { balance: 'balance', feral: 'feral_cat', restoration: 'restoration' },
};
const HEALERS = ['paladin/holy', 'priest/discipline', 'priest/holy', 'shaman/restoration', 'druid/restoration'];
const TANKS = ['warrior/protection', 'paladin/protection'];
const CASTERS = ['paladin/holy', 'priest/discipline', 'priest/holy', 'priest/shadow', 'shaman/elemental',
  'shaman/restoration', 'mage/arcane', 'mage/fire', 'mage/frost', 'warlock/affliction',
  'warlock/demonology', 'warlock/destruction', 'druid/balance', 'druid/restoration'];

// Trees whose in-data name is longer than the spec's.
const TREE_ALIAS = { elementalcombat: 'elemental', shadowmagic: 'shadow', feralcombat: 'feral' };

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

export function parseExport(text) {
  let data;
  try { data = JSON.parse(text.trim()); } catch { throw new Error('That is not an export. Copy the whole line from /jws.'); }
  if (!data || data.format !== 'JplayWowFStats' || data.version !== 1) throw new Error('That is not a JplayWowFStats export.');
  return data;
}

function gearOverride(data, notes) {
  const g = data.gear || {};
  const out = {};
  const add = (k, v) => { if (v) out[k] = (out[k] || 0) + v; };
  for (const k of ['str', 'agi', 'sta', 'int', 'spi', 'armor', 'ap', 'mp5', 'sp', 'heal_power', 'block_value',
    'sp_holy', 'sp_fire', 'sp_nature', 'sp_frost', 'sp_shadow', 'sp_arcane']) add(k, g[k]);
  add('rap', (g.ap || 0) + (g.rap || 0)); // attack power on items counts for ranged too
  add('sp', g.spell_power);
  add('heal_power', g.spell_power);
  add('crit', (g.crit_rating || 0) / RATING.crit);
  add('hit', (g.hit_rating || 0) / RATING.hit);
  add('spell_hit', (g.hit_rating || 0) / RATING.hit);
  add('expertise', (g.expertise_rating || 0) / RATING.expertise);
  add('dodge', (g.dodge_rating || 0) / RATING.dodge);
  add('parry', (g.parry_rating || 0) / RATING.parry);
  add('block', (g.block_rating || 0) / RATING.block);
  add('defense', g.defense_rating);
  if (g.haste_rating) notes.push('Haste on your gear is left out.');
  if (g.feral_ap) notes.push('Feral attack power is left out.');
  if (g.defense_rating) notes.push('Defense is taken as rating points, which is not verified.');

  for (const slot of ['mh', 'oh', 'ranged']) {
    const w = (data.weapons || {})[slot];
    if (!w) continue;
    if (!(w.min > 0 && w.max > 0 && w.speed > 0)) {
      notes.push(`Could not read the ${slot} weapon's damage, so it is left out (is the game in English?).`);
      continue;
    }
    out[slot] = { min: w.min, max: w.max, speed: w.speed, type: w.type };
    if (w.school) out[slot].school = w.school;
  }
  if (data.shield) out.shield = data.shield;
  return out;
}

export function buildFromExport(data, catalog) {
  const notes = [];
  const cls = catalog.classes.find((c) => c.id === String(data.class).toLowerCase());
  if (!cls) throw new Error(`Unknown class ${data.class}.`);

  const race = RACE_FILES[data.race_file]
    || catalog.races.find((r) => norm(r.name) === norm(data.race) || norm(r.name) === norm(data.race_file))?.id
    || catalog.races.find((r) => r.classes.includes(cls.id))?.id;
  if (!RACE_FILES[data.race_file]) notes.push(`Race "${data.race}" was matched to "${race}". Check it.`);

  const talents = {};
  const perTree = {};
  for (const t of data.talents || []) {
    const found = cls.talents.find((x) => norm(x.name) === norm(t.name));
    if (!found) { notes.push(`Talent "${t.name}" is not in the simulator's data.`); continue; }
    talents[found.id] = Math.min(t.rank, found.ranks);
    perTree[found.tree] = (perTree[found.tree] || 0) + talents[found.id];
  }
  const tree = Object.keys(perTree).sort((a, b) => perTree[b] - perTree[a])[0];
  const table = ROTATIONS[cls.id];
  const key = tree ? TREE_ALIAS[norm(tree)] || norm(tree) : Object.keys(table)[0];
  const rotation = table[key];
  if (!tree) notes.push(`No talents found, so the ${rotation} rotation is assumed.`);
  const spec = `${cls.id}/${key}`;

  return {
    spec,
    notes,
    role: HEALERS.includes(spec) ? 'healer' : TANKS.includes(spec) ? 'tank' : 'damage',
    caster: CASTERS.includes(spec),
    build: {
      name: data.name || 'Imported', class: cls.id, race, level: data.level,
      talents, gear: 'imported', gear_override: gearOverride(data, notes), rotation,
    },
  };
}

// In-game character sheet against the simulator's unbuffed one.
const SHEET = [
  ['strength', 'strength'], ['agility', 'agility'], ['stamina', 'stamina'], ['intellect', 'intellect'],
  ['spirit', 'spirit'], ['attack_power', 'attack power'], ['ranged_attack_power', 'ranged attack power'],
  ['melee_crit', 'melee crit %'], ['ranged_crit', 'ranged crit %'], ['spell_crit', 'spell crit %'],
  ['health', 'health'], ['mana', 'mana'], ['armor', 'armor'],
];
export function compareSheet(data, rows) {
  return SHEET.flatMap(([mine, theirs]) => {
    const row = rows.find((r) => r.stat === theirs);
    const game = data.sheet?.[mine];
    if (!row || game === undefined) return [];
    const sim = row.base;
    const off = Math.abs(sim - game) > Math.max(1, Math.abs(game) * 0.02);
    return [{ stat: theirs, game, sim, off }];
  });
}

export function defaultScenario(info) {
  if (info.role === 'healer') return 'heal_dungeon';
  if (info.role === 'tank') return 'pressure';
  return info.build.level < 60 ? 'solo_1' : 'boss';
}

// Which stats to try, how much of each to add, and which one is worth 1.0.
export function weightPlan(info) {
  const { build, role, caster } = info;
  const cls = build.class;
  const scale = Math.max(0.35, build.level / 60);
  const hunter = cls === 'hunter';
  const step = (label, keys, amount, percent = false) => ({
    label, keys, delta: percent ? amount : Math.max(2, Math.round(amount * scale)),
  });
  const common = [step('Stamina', ['sta'], 30)];
  let stats;
  let reference;
  if (caster) {
    reference = role === 'healer' ? 'Healing power' : 'Spell power';
    stats = [
      step(reference, role === 'healer' ? ['heal_power'] : ['sp'], role === 'healer' ? 60 : 40),
      step('Intellect', ['int'], 30), step('Spirit', ['spi'], 30), step('Mana per 5 sec', ['mp5'], 15),
      step('1% crit', ['crit'], 2, true), step('1% spell hit', ['spell_hit'], 2, true), ...common,
    ];
  } else {
    reference = 'Attack power';
    stats = [
      step(reference, ['ap', 'rap'], 60), step('Strength', ['str'], 30), step('Agility', ['agi'], 30),
      step('1% crit', ['crit'], 2, true), step('1% hit', ['hit'], 2, true), ...common,
    ];
    if (hunter || cls === 'paladin' || cls === 'shaman' || cls === 'druid') stats.push(step('Intellect', ['int'], 30));
    if (cls === 'paladin' || cls === 'shaman' || cls === 'druid') stats.push(step('Spell power', ['sp'], 40));
  }
  if (role === 'tank') stats.push(step('Armor', ['armor'], 600));
  // weapon damage is tried by raising the weapon the character holds
  if (!caster) {
    const hands = hunter ? [['ranged', 'Ranged DPS']] : [['mh', 'Weapon DPS'], ['oh', 'Off-hand DPS']];
    for (const [slot, label] of hands) {
      if (build.gear_override?.[slot]) stats.push({ ...step(label, [], 8), weapon: slot });
    }
  }
  return { reference, stats };
}

export function weightBuilds(build, plan) {
  return [build, ...plan.stats.map((s) => {
    const gear = { ...build.gear_override };
    for (const k of s.keys) gear[k] = (gear[k] || 0) + s.delta;
    if (s.weapon) {
      const w = gear[s.weapon];
      const add = s.delta * w.speed;
      gear[s.weapon] = { ...w, min: w.min + add, max: w.max + add };
    }
    return { ...build, name: `+${s.delta} ${s.label}`, gear_override: gear };
  })];
}

// `result` is the engine's answer to {op:'result'}: build i+1 against build 0.
export function weightsFrom(result, plan) {
  const primary = result.scenario.primary;
  const rows = plan.stats.map((s, i) => {
    const p = result.paired.find((x) => x.metric === primary && x.a === 0 && x.b === i + 1);
    if (!p) throw new Error(`No result for ${s.label}.`);
    return {
      label: s.label, per: p.diff / s.delta, lo: p.lo / s.delta, hi: p.hi / s.delta,
      clear: p.lo > 0 || p.hi < 0,
    };
  });
  const ref = rows.find((r) => r.label === plan.reference);
  const usable = ref && ref.clear && ref.per > 0;
  for (const r of rows) {
    r.weight = usable ? r.per / ref.per : null;
    r.margin = usable ? (r.hi - r.lo) / 2 / ref.per : null;
  }
  return { primary, reference: plan.reference, usable, rows };
}
