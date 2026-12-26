# JplayWowFStats

Stat weights and combat simulation for World of Warcraft: Forever, built on
[lovelaced/forever-sim](https://github.com/lovelaced/forever-sim) (see NOTICE).

**Status: the Rust engine has not been compiled or tested in this repository
yet.** The addon and the import and weight logic are tested against stand-ins
only, and nothing has run in the game.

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

## Deployment

https://stats.jplay.cloud, from the `wowstats` app in jpvaneerde/argocd.
Build the image by hand: Actions tab, `image`, Run workflow. It pushes
`ghcr.io/jpvaneerde/jplaywowfstats`. After a new build, restart the deployment:

    kubectl -n wowstats rollout restart deployment wowstats

## What to check first

- **Sheet comparison.** Red rows mean the simulator's character differs from
  yours. Enchants are probably missing from the item stats.
- **Data age.** Talents and spells are from client build 1.60.1.70425. Base
  stats and attack tables are Classic values, as the client does not include
  them.
- **Rating conversions** are in `web/statlib.js` (`RATING`).
- **Not counted:** haste, feral attack power, item procs, set bonuses.

## Tests

    node --test tests/web/statlib.test.mjs

The other files in `tests/web` come with the engine. They fail at present, and the cause
has not been checked.
