// node --test tests/web/*.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as lib from '../../web/statlib.js';

const catalog = {
  classes: [{ id: 'warrior', talents: [
    { id: 'improved_rend', name: 'Improved Rend', tree: 'Arms', ranks: 3 },
    { id: 'cruelty', name: 'Cruelty', tree: 'Fury', ranks: 5 },
  ] }],
  races: [{ id: 'night_elf', name: 'Night Elf', classes: ['warrior'] }],
};
const data = {
  format: 'JplayWowFStats', version: 1, class: 'WARRIOR', race: 'Night Elf', race_file: 'NightElf', level: 20,
  talents: [{ name: 'Improved Rend', rank: 3 }, { name: 'Brand New', rank: 1 }],
  gear: { str: 5, ap: 10, crit_rating: 14 },
  weapons: { mh: { type: 'axe2h', min: 40, max: 61, speed: 3.5 } },
  sheet: { strength: 30, attack_power: 80 },
};

test('an export becomes a build', () => {
  const info = lib.buildFromExport(lib.parseExport(JSON.stringify(data)), catalog);
  assert.equal(info.spec, 'warrior/arms');
  assert.equal(info.build.rotation, 'arms_2h');
  assert.equal(info.build.race, 'night_elf');
  assert.deepEqual(info.build.talents, { improved_rend: 3 });
  assert.equal(info.build.gear_override.crit, 1);
  assert.equal(info.build.gear_override.rap, 10);
  assert.ok(info.notes.some((n) => n.includes('Brand New')));
  assert.equal(lib.defaultScenario(info), 'solo_1');
});

test('rubbish is refused', () => {
  assert.throws(() => lib.parseExport('hello'));
  assert.throws(() => lib.parseExport('{"format":"other"}'));
});

test('the sheet comparison flags differences', () => {
  const rows = lib.compareSheet(data, [{ stat: 'strength', base: 30 }, { stat: 'attack power', base: 60 }]);
  assert.deepEqual(rows.map((r) => r.off), [false, true]);
});

test('weights are relative to attack power', () => {
  const info = lib.buildFromExport(data, catalog);
  const plan = lib.weightPlan(info);
  const builds = lib.weightBuilds(info.build, plan);
  assert.equal(builds.length, plan.stats.length + 1);
  assert.equal(builds[1].gear_override.ap, 10 + plan.stats[0].delta);
  assert.equal(info.build.gear_override.ap, 10, 'the base build is untouched');
  const paired = plan.stats.map((s, i) => ({ metric: 'dps', a: 0, b: i + 1, diff: s.delta * (i ? 2 : 1), lo: s.delta * 0.5, hi: s.delta * 2.5 }));
  const w = lib.weightsFrom({ scenario: { primary: 'dps' }, paired }, plan);
  assert.equal(w.rows[0].weight, 1);
  assert.equal(w.rows[1].weight, 2);
});

test('every talent tree of every class gets a rotation that exists', () => {
  const dir = new URL('../../data/base/classes/', import.meta.url);
  let trees = 0;
  for (const file of readdirSync(dir)) {
    const id = file.replace('.toml', '');
    const text = readFileSync(new URL(file, dir), 'utf8');
    const rotations = [...text.matchAll(/^\[rotations\.(\w+)\]/gm)].map((m) => m[1]);
    for (const tree of new Set([...text.matchAll(/^tree = "([^"]+)"/gm)].map((m) => m[1]))) {
      const c = { classes: [{ id, talents: [{ id: 't', name: 'T', tree, ranks: 1 }] }], races: [] };
      const info = lib.buildFromExport({ ...data, class: id.toUpperCase(), talents: [{ name: 'T', rank: 1 }] }, c);
      assert.ok(rotations.includes(info.build.rotation), `${id} ${tree}: ${info.build.rotation}`);
      trees += 1;
    }
  }
  assert.equal(trees, 27);
});
