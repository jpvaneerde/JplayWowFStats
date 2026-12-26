# JplayWowFStats

Stat weights and combat simulation for World of Warcraft: Forever, built on
[lovelaced/forever-sim](https://github.com/lovelaced/forever-sim) (see NOTICE).

**Status:** the image builds and https://stats.jplay.cloud calculates weights for a
made-up test export. The Rust tests have not been run here, and the addon has not
run in the game.

## Use

1. Copy `addon/JplayWowFStats` into
   `World of Warcraft/_forever_/Interface/AddOns/`.
2. Build the engine and start the local server:

       rustup target add wasm32-unknown-unknown
       cargo test --release
       cargo build --profile dist --lib --target wasm32-unknown-unknown
       cp target/wasm32-unknown-unknown/dist/forever_sim.wasm web/fsim.wasm
       cargo run --release -- serve

3. In game, without buffs, type `/jws` and copy the line.
4. Open http://localhost:8080/stats.html, paste, and calculate.

The full simulator (talent builds, comparisons) is at http://localhost:8080.

## Gear suggestions

After weights are calculated, `stats.html` ranks items per slot and filters by
loot source. Item data is `web/geardb.json`; refresh it with
`tools/build_gear.py` (see the top of that file). One slot at a time: hit caps,
set bonuses and item effects are not counted.

## Deployment

https://stats.jplay.cloud, from the `wowstats` app in jpvaneerde/argocd.
Build the image by hand: Actions tab, `image`, Run workflow. It pushes
`ghcr.io/jpvaneerde/jplaywowfstats`. To roll it out, set `newTag` to `sha-<commit>` in the app's kustomization.

## What to check first

- **Sheet comparison.** Red rows mean the simulator's character differs from
  yours. Enchants are probably missing from the item stats.
- **Data age.** Talents and spells are from client build 1.60.1.70425. Base
  stats and attack tables are Classic values, as the client does not include
  them.
- **Rating conversions** are in `web/statlib.js` (`RATING`).
- **Not counted:** haste, feral attack power, item procs, set bonuses.

## Tests

    node --test tests/web/statlib.test.mjs tests/web/gearlib.test.mjs

The other files in `tests/web` come with the engine. They fail at present, and the cause
has not been checked.
