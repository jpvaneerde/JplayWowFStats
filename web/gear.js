// The gear panel: suggestions per slot, source filters, editable weights.
import { suggest, SOURCES, factionOf } from './gearlib.js';

const $ = (id) => document.getElementById(id);
const KEY = 'jplaywowfstats.v1';
let db;
let state;
const filter = { sources: new Set(SOURCES.map(([id]) => id).filter((id) => id !== 'pvp' && id !== 'raid')), place: '', level: 60 };
const open = new Set();

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
}
const num = (x) => (Math.round(x * 10) / 10).toString();
const label = Object.fromEntries(SOURCES);

function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...state, sources: [...filter.sources] })); } catch { /* private window */ }
}

function itemLink(item) {
  return el('a', {
    class: `item q${item.q}`, href: `https://www.wowhead.com/forever/item=${item.id}`,
    target: '_blank', rel: 'noopener',
  }, item.n);
}

function sourceText(s) {
  const chance = s.p ? ` ${s.p}%` : '';
  return [label[s.c].replace(/s$/, ''), s.w, s.by].filter(Boolean).join(' · ') + chance;
}

function entry({ item, gain, total, sources }) {
  const tags = [
    el('span', { class: 'tag' }, `level ${item.rl || 1}`),
    item.fx ? el('span', { class: 'tag warn', title: 'Its equip, use or proc effect is not counted' }, 'effect not counted') : null,
    item.e ? el('span', { class: 'tag warn', title: 'Values taken from the Classic item; Forever may differ' }, 'Classic values') : null,
  ];
  return el('li', {},
    el('div', { class: 'row' }, itemLink(item), el('b', { class: 'gain' }, gain === null ? num(total) : `+${num(gain)}`)),
    el('div', { class: 'meta' }, ...tags),
    el('div', { class: 'from' }, sources.slice(0, 3).map(sourceText).join('  |  ') + (sources.length > 3 ? `  (+${sources.length - 3} more)` : '')));
}

function card({ slot, comparable, current, best, count }) {
  const top = best[0];
  const worn = current.length
    ? current.map((c) => el('div', { class: 'worn' }, c.item ? itemLink(c.item) : `Unknown item ${c.id}`, el('span', {}, num(c.total))))
    : [el('div', { class: 'worn none' }, 'Nothing worn')];
  const expanded = open.has(slot.id);
  return el('article', { class: `slot${top?.gain ? ' better' : ''}` },
    el('header', {}, el('h3', {}, slot.label),
      top ? el('span', { class: 'badge' }, top.gain === null ? `${count} options` : `+${num(top.gain)}`) : el('span', { class: 'badge ok' }, 'no upgrade')),
    ...worn,
    comparable ? null : el('p', { class: 'hint' }, 'You wear a two-hander, so these show their own value. Compare them as a pair.'),
    best.length ? el('ul', {}, ...best.slice(0, expanded ? best.length : 1).map(entry)) : null,
    best.length > 1 ? el('button', { type: 'button', class: 'more', onclick: () => { if (expanded) open.delete(slot.id); else open.add(slot.id); render(); } },
      expanded ? 'Show less' : `Show ${best.length - 1} more`) : null);
}

function render() {
  const results = suggest(db, state.worn, state.weights, state.who, filter);
  $('slots').replaceChildren(...results.map(card));
  const total = results.reduce((sum, r) => {
    // a two-hander and a pair of one-handers cannot both count
    if (r.slot.id === 'mainhand' || r.slot.id === 'offhand') return sum;
    return sum + (r.best[0]?.gain || 0);
  }, 0);
  $('total').textContent = `+${num(total)}`;
}

function controls() {
  $('chips').replaceChildren(...SOURCES.map(([id, name]) => el('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(filter.sources.has(id)),
    onclick: (e) => {
      if (filter.sources.has(id)) filter.sources.delete(id); else filter.sources.add(id);
      e.target.setAttribute('aria-pressed', String(filter.sources.has(id)));
      save();
      render();
    },
  }, name)));

  const faction = factionOf(state.who.race);
  const places = new Set();
  for (const item of db.items) {
    for (const s of item.src) if ((s.c === 'dungeon' || s.c === 'raid') && s.w && (!faction || !s.f || s.f === faction)) places.add(s.w);
  }
  $('place').replaceChildren(el('option', { value: '' }, 'Anywhere'), ...[...places].sort().map((p) => el('option', { value: p }, p)));
  $('place').value = filter.place;
  $('level').value = filter.level;
  $('edit').replaceChildren(...Object.entries(state.weights).map(([name, value]) => el('label', {}, name,
    el('input', {
      type: 'number', step: '0.1', min: '0', value,
      oninput: (e) => { state.weights[name] = Number(e.target.value) || 0; save(); render(); },
    }))));
}

export async function showWeights(next) {
  state = next;
  filter.level = state.who.level;
  filter.place = '';
  save();
  $('gear').hidden = false;
  try {
    if (!db) {
      $('slots').textContent = 'Loading items…';
      const res = await fetch(new URL('geardb.json', import.meta.url));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      db = await res.json();
      $('dbinfo').textContent = `Items from Zenial Gear Data, client build ${db.game}.`;
    }
    controls();
    render();
  } catch (e) {
    $('slots').textContent = `The item list could not be loaded: ${e.message}`;
  }
}

// Brings back the last character and its weights; returns its export line.
export function restore() {
  $('place').addEventListener('change', (e) => { filter.place = e.target.value; render(); });
  $('level').addEventListener('change', (e) => {
    filter.level = Math.min(60, Math.max(1, Number(e.target.value) || state.who.level));
    e.target.value = filter.level;
    render();
  });
  let saved;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
  if (!saved?.weights) return null;
  const { sources, ...rest } = saved;
  if (sources) filter.sources = new Set(sources);
  showWeights(rest);
  return rest.export;
}
