# Dice Arena v0.2 (beta)

Offline personal battle dashboard for local tabletop play. Choose a Role, roll Attack or Defense, and use skills and Items on the same screen. Players share outgoing ATK and returned damage at the table. Count target directions among surviving players. For highest-HP and free-choice rules, select the target at the table using the instruction shown. Role skills display the permitted range or candidates. Copy the full history as text or export the game record as JSON from the history panel.

## Run locally

Use Node 24 from `.nvmrc`.

```sh
nvm use
npm ci
npm test
npm run typecheck
npm run lint
npm run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000/). The browser needs one successful online visit to precache the app and portraits. Play data is local to that browser and site. The access gate uses the same code as Not Enough Mana. Its unlocked state is saved separately from the game; use **ล็อกแอป** to return to the gate.

The static build works at the site root or a project subpath such as `/dice-arena/`. Publish the contents of `dist/` as the GitHub Pages artifact, or serve the repository root as a static Pages site. Keep `.nojekyll`. Bump the cache version in `sw.js` when releasing changed runtime assets.

The [frozen V20.0 config](data/dice_arena_v20_0_balance.json) supplies the Role stats. [The original design conversation](https://chatgpt.com/c/6b1ebe85-0548-83ec-b570-c17b9d030b5a) supplies the item catalog and frozen Python Simulator. Attack and Defense use its Config 0 tables, weights, role mechanics, damage timing and item drops. A new game draws one of the five non-Mirror Items uniformly. Bot strategies in the Simulator model player choices during balance runs. In the app the player makes those choices.
