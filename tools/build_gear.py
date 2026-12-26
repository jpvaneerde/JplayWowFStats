#!/usr/bin/env python3
"""Turn Zenial Gear Data (GPL-3.0) into the compact web/geardb.json.

    git clone https://github.com/ZenialAddons/Zenial-Gear-Data
    python3 tools/build_gear.py Zenial-Gear-Data/data/gear.json web/geardb.json
"""
import json
import sys

# inventory types that go in an equipment slot
SLOTS = {1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22, 23, 25, 26, 28}
KEEP = ('n', 'q', 'il', 'rl', 's', 'c', 'k', 'cl', 'ra', 'u', 'e', 'ar', 'd', 'st')


def main(src, out):
    db = json.load(open(src, encoding='utf-8'))
    npcs, objs, quests = db['npcs'], db['objects'], db['quests']

    def name(table, key):
        return table.get(str(key), {}).get('n')

    def place(rec):
        """(category, where) for something standing in the world."""
        inst = db['instances'].get(str(rec.get('i')))
        if inst:
            return ('raid' if inst.get('raid') else 'dungeon'), inst['n']
        return 'world', name(db['zones'], rec.get('z'))

    def source(s):
        t, f, who, p = s['t'], None, None, s.get('p')
        need = cl = None
        if t in ('drop', 'obj'):
            rec = (npcs if t == 'drop' else objs).get(str(s['id']), {})
            cat, where = place(rec)
            who = rec.get('n')
        elif t == 'vendor':
            rec = npcs.get(str(s['id']), {})
            cat, where, who, f = 'vendor', name(db['zones'], rec.get('z')), rec.get('n'), rec.get('f')
        elif t == 'quest':
            rec = quests.get(str(s['id']), {})
            cat, where, who, f = 'quest', name(db['zones'], rec.get('z')), rec.get('n'), rec.get('f')
            need, cl = rec.get('rl') or rec.get('l'), rec.get('cl')
        elif t == 'craft':
            cat, where, who = 'craft', name(db['skills'], s['sk']), None
            if s.get('lv'):
                who = f"skill {s['lv']}"
        elif t == 'world':
            cat, where, who = 'worlddrop', None, f"creatures level {s['lo']}-{s['hi']}"
        elif t == 'cont':
            cat, where, who = 'container', None, s.get('n')
        elif t == 'pvp':
            cat, where, who = 'pvp', None, f"rank {s['rank']}"
        elif t == 'rep':
            cat, where, who = 'rep', name(db['factions'], s['f']), None
        else:
            return None
        out = {'c': cat}
        if where:
            out['w'] = where
        if who:
            out['by'] = who
        if p:
            out['p'] = p
        if f:
            out['f'] = f
        if need and need > 0:
            out['l'] = need
        if cl:
            out['cl'] = cl
        return out

    items = []
    for key, it in db['items'].items():
        if it.get('s') not in SLOTS:
            continue
        row = {'id': int(key), **{k: it[k] for k in KEEP if k in it}}
        if it.get('fx') or it.get('pd'):
            row['fx'] = 1
        # one line per (category, place, side), best chance first
        seen, sources = set(), []
        for s in it.get('src', []):
            r = source(s)
            if r and (r['c'], r.get('w'), r.get('f'), r.get('cl')) not in seen:
                seen.add((r['c'], r.get('w'), r.get('f'), r.get('cl')))
                sources.append(r)
        row['src'] = sources
        # many items have no level requirement of their own (quest rewards):
        # go by the quest, else by the item level
        if not row.get('rl'):
            quest = [x['l'] for x in sources if x.get('l')]
            row['rl'] = min(quest) if quest else max(1, min(60, row.get('il', 1) - 5))
        items.append(row)

    classes = {k: {x: v[x] for x in ('mask', 'armor', 'weapons', 'dual') if x in v}
               for k, v in db['classes'].items()}
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump({'game': db['game'], 'classes': classes, 'items': items}, fh,
                  ensure_ascii=False, separators=(',', ':'))
    print(len(items), 'items,', sum(1 for i in items if i['src']), 'with a source')


if __name__ == '__main__':
    main(*sys.argv[1:3])
