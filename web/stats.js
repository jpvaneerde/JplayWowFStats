// The stat weights page: paste an export, check it, run the fights.
import {
  parseExport, buildFromExport, compareSheet, defaultScenario, weightPlan, weightBuilds, weightsFrom,
} from './statlib.js';
import { showWeights, restore } from './gear.js';

const $ = (id) => document.getElementById(id);
let worker;
let next = 1;
const waiting = new Map();

// One worker running fsim.wasm; protocol in worker.js.
function call(req) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url));
    worker.onmessage = ({ data: { id, res, fatal } }) => {
      const p = waiting.get(id);
      waiting.delete(id);
      if (fatal) p?.reject(new Error(fatal));
      else p?.resolve(JSON.parse(res));
    };
    worker.onerror = (e) => {
      for (const p of waiting.values()) p.reject(new Error(e.message || 'The simulator failed to start.'));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, req: JSON.stringify(req) });
  }).then((res) => {
    if (res.error) throw new Error(res.error);
    return res;
  });
}

let data;
let info;

function cell(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function table(el, head, rows) {
  el.replaceChildren();
  const tr = document.createElement('tr');
  head.forEach((h) => tr.append(cell('th', h)));
  el.append(tr);
  for (const row of rows) {
    const line = document.createElement('tr');
    row.cells.forEach((c) => line.append(cell('td', c, row.cls)));
    el.append(line);
  }
}
const num = (x) => (Math.round(x * 100) / 100).toString();

async function load() {
  $('error').textContent = '';
  $('results').hidden = true;
  $('check').hidden = true;
  $('gear').hidden = true;
  try {
    data = parseExport($('export').value);
    const catalog = await call({ op: 'catalog' });
    info = buildFromExport(data, catalog);
    const sheet = await call({ op: 'sheet', build: info.build });
    $('who').textContent = `${info.build.name}: level ${info.build.level} ${info.spec.replace('/', ', ')}`;
    const notes = [...info.notes];
    if (sheet.unmodelled.length) notes.push(`These talents have no effect in the simulator yet: ${sheet.unmodelled.join(', ')}.`);
    if (data.build !== catalog.data_build?.split('.').pop()) {
      notes.push(`Your game is build ${data.build}; the talent and spell data is ${catalog.data_build}.`);
    }
    $('notes').replaceChildren(...notes.map((n) => cell('li', n)));
    table($('sheet'), ['Stat', 'In game', 'Simulator'], compareSheet(data, sheet.rows)
      .map((r) => ({ cells: [r.stat, num(r.game), num(r.sim)], cls: r.off ? 'off' : '' })));
    $('scenario').replaceChildren(...catalog.scenarios.map((s) => {
      const o = cell('option', `${s.id}: ${s.desc}`);
      o.value = s.id;
      return o;
    }).filter((o) => !/^(duel|strike_first|struck_first)$/.test(o.value)));
    $('scenario').value = defaultScenario(info);
    $('check').hidden = false;
  } catch (e) {
    $('error').textContent = e.message;
  }
}

async function run() {
  $('error').textContent = '';
  $('run').disabled = true;
  let id;
  try {
    const plan = weightPlan(info);
    const reps = Number($('reps').value);
    // every build fights the same dice, a fixed number of times
    ({ id } = await call({
      op: 'start', scenario: $('scenario').value, builds: weightBuilds(info.build, plan),
      min_reps: reps, max_reps: reps, precision: 0, keep: [],
    }));
    for (;;) {
      const p = await call({ op: 'step', id, reps: 8 });
      $('progress').textContent = `${p.reps} of ${p.max_reps} fights each`;
      if (p.finished) break;
    }
    const w = weightsFrom(await call({ op: 'result', id }), plan);
    $('headline').textContent = w.usable
      ? `Worth of one point, with ${w.reference} = 1 (measured on ${w.primary})`
      : `${w.reference} made no clear difference, so there is no scale. Try more fights or another test.`;
    table($('weights'), ['Stat', 'Weight', '±', `${w.primary} per point`], w.rows.map((r) => ({
      cells: [r.label, r.weight === null ? '–' : num(r.weight), r.margin === null ? '–' : num(r.margin), r.per.toFixed(3)],
      cls: r.clear ? '' : 'unclear',
    })));
    if (w.usable) {
      showWeights({
        export: $('export').value,
        who: { class: info.build.class, race: info.build.race, level: info.build.level, spec: info.spec, caster: info.caster, name: info.build.name },
        worn: data.items || [],
        // a stat within the noise starts at zero; it can be changed by hand
        weights: Object.fromEntries(w.rows.map((r) => [r.label, r.clear ? Math.max(0, Math.round(r.weight * 100) / 100) : 0])),
      });
    } else {
      $('gear').hidden = true;
    }
    $('results').hidden = false;
  } catch (e) {
    $('error').textContent = e.message;
  } finally {
    if (id !== undefined) call({ op: 'drop', id }).catch(() => {});
    $('run').disabled = false;
  }
}

$('load').addEventListener('click', load);
$('run').addEventListener('click', run);

const saved = restore();
if (saved) $('export').value = saved;
