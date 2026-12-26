// Ranks gear by stat weights. No DOM here, so it can be tested with node.

// Slots as shown on the page. `worn` are the game's inventory slot ids,
// `types` the item inventory types that fit.
export const SLOTS = [
  { id: 'head', label: 'Head', worn: [1], types: [1] },
  { id: 'neck', label: 'Neck', worn: [2], types: [2] },
  { id: 'shoulder', label: 'Shoulders', worn: [3], types: [3] },
  { id: 'back', label: 'Back', worn: [15], types: [16] },
  { id: 'chest', label: 'Chest', worn: [5], types: [5, 20] },
  { id: 'wrist', label: 'Wrists', worn: [9], types: [9] },
  { id: 'hands', label: 'Hands', worn: [10], types: [10] },
  { id: 'waist', label: 'Waist', worn: [6], types: [6] },
  { id: 'legs', label: 'Legs', worn: [7], types: [7] },
  { id: 'feet', label: 'Feet', worn: [8], types: [8] },
  { id: 'finger', label: 'Rings', worn: [11, 12], types: [11] },
  { id: 'trinket', label: 'Trinkets', worn: [13, 14], types: [12] },
  { id: 'twohand', label: 'Two-hand', worn: [16], types: [17] },
  { id: 'mainhand', label: 'Main hand', worn: [16], types: [13, 21] },
  { id: 'offhand', label: 'Off hand', worn: [17], types: [13, 14, 22, 23] },
  { id: 'ranged', label: 'Ranged / relic', worn: [18], types: [15, 25, 26, 28] },
];

export const SOURCES = [
  ['dungeon', 'Dungeons'], ['raid', 'Raids'], ['quest', 'Quests'], ['craft', 'Crafted'],
  ['vendor', 'Vendors'], ['world', 'Open world'], ['worlddrop', 'World drops'],
  ['container', 'Chests and bags'], ['rep', 'Reputation'], ['pvp', 'PvP'],
];

const RACE_BIT = { human: 1, orc: 2, dwarf: 3, night_elf: 4, undead: 5, tauren: 6, gnome: 7, troll: 8 };
const FACTION = { human: 'A', dwarf: 'A', night_elf: 'A', gnome: 'A', orc: 'H', undead: 'H', tauren: 'H', troll: 'H' };
export const factionOf = (race) => FACTION[race] || null;

// The school whose "+damage" counts for a spec.
const SCHOOL = {
  'mage/arcane': 'arcane', 'mage/fire': 'fire', 'mage/frost': 'frost', 'warlock/affliction': 'shadow',
  'warlock/demonology': 'shadow', 'warlock/destruction': 'shadow', 'priest/shadow': 'shadow',
  'priest/discipline': 'holy', 'priest/holy': 'holy', 'paladin/holy': 'holy',
  'shaman/elemental': 'nature', 'druid/balance': 'arcane',
};

// How much of one weighted stat an item carries.
function amount(label, item, who) {
  const s = item.st || {};
  const n = (k) => s[k] || 0;
  switch (label) {
    case 'Attack power': return n('ap') + (who.class === 'hunter' ? n('rap') : 0);
    case 'Strength': return n('str');
    case 'Agility': return n('agi');
    case 'Stamina': return n('sta');
    case 'Intellect': return n('int');
    case 'Spirit': return n('spi');
    case 'Mana per 5 sec': return n('mp5');
    case 'Spell power': return n('sp') + n(`sp_${SCHOOL[who.spec]}`);
    case 'Healing power': return n('sp') + n('heal');
    case '1% crit': return n('crit') + (who.caster ? n('scrit') : 0);
    case '1% hit': return n('hit');
    case '1% spell hit': return n('hit') + n('shit');
    case 'Armor': return (item.ar || 0) + n('barmor');
    default: return 0;
  }
}

// An item's value in the given slot, in points of the reference stat.
export function score(item, slot, weights, who) {
  let total = 0;
  for (const [label, w] of Object.entries(weights)) {
    if (w) total += w * amount(label, item, who);
  }
  const dps = item.d ? item.d[3] : 0;
  if (dps) {
    if (slot === 'twohand' || slot === 'mainhand') total += (weights['Weapon DPS'] || 0) * dps;
    else if (slot === 'offhand') total += (weights['Off-hand DPS'] ?? (weights['Weapon DPS'] || 0) / 2) * dps;
    else if (slot === 'ranged') total += (weights['Ranged DPS'] || 0) * dps;
  }
  return total;
}

// Can this character use the item in this slot by `level`?
export function usable(item, slot, db, who, level) {
  if (!slot.types.includes(item.s)) return false;
  if ((item.rl || 0) > level) return false;
  const cls = db.classes[who.class.toUpperCase()];
  if (!cls) return false;
  if (item.cl && !(item.cl & cls.mask)) return false;
  const bit = RACE_BIT[who.race];
  if (item.ra && bit && !(item.ra & (2 ** (bit - 1)))) return false;
  const dual = cls.dual !== undefined && level >= cls.dual;
  if (slot.id === 'offhand' && (item.s === 13 || item.s === 22) && !dual) return false;
  if (item.c === 2) return cls.weapons.includes(item.k || 0);
  // armour types; cloaks are cloth but everyone wears them
  if (item.c === 4 && item.s !== 16 && item.k) {
    const from = cls.armor[String(item.k)];
    return from !== undefined && level >= from;
  }
  return true;
}

// Where the item can be had, keeping only the wanted sources.
export function matchingSources(item, filter, faction, classMask = 0) {
  return item.src.filter((s) => filter.sources.has(s.c)
    && (!s.cl || (s.cl & classMask))
    && (!s.l || s.l <= filter.level)
    && (!faction || !s.f || s.f === faction)
    && (!filter.place || s.w === filter.place));
}

// For every slot: what is worn and the best items that pass the filter.
export function suggest(db, worn, weights, who, filter, limit = 15) {
  const byId = new Map(db.items.map((i) => [i.id, i]));
  const faction = factionOf(who.race);
  const wornIds = new Set((worn || []).map((w) => w.id));
  const at = (invSlot) => {
    const w = (worn || []).find((x) => x.slot === invSlot);
    return w ? { id: w.id, item: byId.get(w.id) || null } : null;
  };
  const value = (w, slot) => (w?.item ? score(w.item, slot, weights, who) : 0);
  const two = at(16)?.item?.s === 17;

  return SLOTS.map((slot) => {
    const current = slot.worn.map(at);
    // the two-hander is shown in its own slot, not as a main hand
    if (slot.id === 'mainhand' && two) current[0] = null;
    if (slot.id === 'twohand' && !two) current[0] = null;
    // with two places (rings, trinkets) the weaker one is replaced
    let base = Math.min(...current.map((w) => value(w, slot.id)));
    if (slot.id === 'twohand' && !two) base = value(at(16), 'mainhand') + value(at(17), 'offhand');
    // one-handers cannot be compared with a worn two-hander on their own
    const comparable = !(two && (slot.id === 'mainhand' || slot.id === 'offhand'));

    const found = [];
    for (const item of db.items) {
      if (wornIds.has(item.id) || !usable(item, slot, db, who, filter.level)) continue;
      const sources = matchingSources(item, filter, faction, db.classes[who.class.toUpperCase()]?.mask);
      if (!sources.length) continue;
      const total = score(item, slot.id, weights, who);
      if (total <= 0 || (comparable && total <= base)) continue;
      found.push({ item, total, gain: comparable ? total - base : null, sources });
    }
    found.sort((a, b) => b.total - a.total || b.item.il - a.item.il);
    return {
      slot,
      comparable,
      current: current.filter(Boolean).map((w) => ({ ...w, total: value(w, slot.id) })),
      best: found.slice(0, limit),
      count: found.length,
    };
  });
}
