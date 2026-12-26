// node --test tests/web/gearlib.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as gear from '../../web/gearlib.js';
import { weightPlan, weightBuilds } from '../../web/statlib.js';

const db = JSON.parse(readFileSync(new URL('../../web/geardb.json', import.meta.url)));
const who = { class: 'warrior', race: 'night_elf', level: 20, spec: 'warrior/arms', caster: false };
const weights = { 'Attack power': 1, Strength: 2, Agility: 0.7, '1% hit': 5, '1% crit': 3, Stamina: 0.5, 'Weapon DPS': 6 };
const all = () => ({ sources: new Set(gear.SOURCES.map(([id]) => id)), place: '', level: 20 });
const slot = (results, id) => results.find((r) => r.slot.id === id);

test('suggestions respect class, level, armour type and order', () => {
  for (const r of gear.suggest(db, [], weights, who, all())) {
    let last = Infinity;
    for (const { item, total, sources } of r.best) {
      assert.ok((item.rl || 0) <= 20, `${item.n} needs ${item.rl}`);
      if (item.c === 4 && item.k >= 1 && item.k <= 4 && item.s !== 16) assert.ok(item.k <= 3, `${item.n} is plate`);
      assert.ok(total <= last && sources.length);
      last = total;
    }
  }
});

test('source and dungeon filters are applied', () => {
  const filter = { ...all(), sources: new Set(['dungeon']), place: 'Deadmines' };
  const results = gear.suggest(db, [], weights, who, filter);
  const found = results.flatMap((r) => r.best);
  assert.ok(found.length > 0);
  for (const f of found) assert.ok(f.sources.every((s) => s.c === 'dungeon' && s.w === 'Deadmines'));
});

test('gains are against the worn item, rings against the weaker one', () => {
  const first = slot(gear.suggest(db, [], weights, who, all()), 'head').best;
  const worn = [{ id: first[1].item.id, slot: 1 }];
  const head = slot(gear.suggest(db, worn, weights, who, all()), 'head');
  assert.ok(Math.abs(head.best[0].gain - (first[0].total - first[1].total)) < 1e-9);
  const ring = slot(gear.suggest(db, [], weights, who, all()), 'finger').best[0];
  const one = slot(gear.suggest(db, [{ id: ring.item.id, slot: 11 }], weights, who, all()), 'finger');
  assert.equal(one.best[0].gain, one.best[0].total);
});

test('a worn two-hander is compared as a two-hander', () => {
  const two = slot(gear.suggest(db, [], weights, who, all()), 'twohand').best;
  const results = gear.suggest(db, [{ id: two[1].item.id, slot: 16 }], weights, who, all());
  assert.ok(slot(results, 'twohand').best[0].gain < two[0].total);
  assert.equal(slot(results, 'mainhand').comparable, false);
});

test('weapon damage gets its own weight', () => {
  const build = { class: 'warrior', level: 20, gear_override: { mh: { min: 40, max: 61, speed: 3.5 } } };
  const plan = weightPlan({ build, role: 'damage', caster: false });
  const i = plan.stats.findIndex((s) => s.label === 'Weapon DPS');
  const changed = weightBuilds(build, plan)[i + 1].gear_override.mh;
  assert.equal(changed.min, 40 + plan.stats[i].delta * 3.5);
  assert.equal(build.gear_override.mh.min, 40);
});

test('class quests and quest levels keep high or foreign rewards away', () => {
  const results = gear.suggest(db, [], weights, who, all());
  const found = results.flatMap((r) => r.best);
  assert.ok(!found.some((f) => f.item.n.startsWith('Darkmantle')));
  for (const f of found) assert.ok(f.sources.every((s) => !s.l || s.l <= 20));
});
