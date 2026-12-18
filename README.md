# Emberfall Duels

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/peotab-rgb/emberfall-duels/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/peotab-rgb/emberfall-duels/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

A complete duelling card battler in the browser: you against **the Warden**,
keeper of the four suits. Built for the make.fun bounty
`best-card-game-20261218-0000` ("Make the best card game").

You start at **30 life**; the Warden, going second, starts at **33**. Play
creatures and spells with energy that
grows every turn, chain cards of the same faction for a **combo discount**,
and read the Warden's telegraphed intent to counter its next move. First hero
to 0 life loses.

## The four factions

Told apart by colour **and** shape glyph:

- **▲ Ember** (orange flame) — fast attackers, Pierce, burn spells
- **≈ Tide** (blue wave) — sturdy Guards, healing, card draw
- **❧ Thorn** (green leaf) — growing walls and buffs
- **★ Star** (gold star) — Drain, burst damage, big finishers

## Keywords

- **Guard** — enemies must attack this creature first
- **Surge** — can attack the turn it is played
- **Drain** — damage it deals heals your hero
- **Pierce** — excess damage spills onto the enemy hero
- **Combo** — chaining a card of the same faction as your previous card this
  turn makes it cost 1 less energy

## How to play

- **Mouse:** click a hand card to select it, click again (or press Enter) to
  play it; targeted spells then ask you to click a glowing target. Click a
  ready creature, then a glowing enemy, to attack. Click **END TURN** when done.
- **Keyboard:** `1`–`7` select a hand card, `Enter` plays it, `E` ends the
  turn, `Esc` deselects, `M` toggles sound.
- Watch the **Warden Intent** panel: it announces what the Warden plans next
  turn, so you can hold removal, protect your hero, or race for lethal.
- Sound is synthesized with WebAudio — no audio files. Everything is offline:
  no network requests, no external fonts or libraries.

## How to run

Serve the `game/` folder statically, or just open `game/index.html` in a
desktop browser:

```sh
node serve.ts          # then open http://localhost:8080
```

The game renders on a fixed 1280×800 canvas, CSS-scaled to fit the window.

Screenshot scenes (deterministic): `?shot=table&seed=7`, `?shot=title&seed=7`,
`?shot=win&seed=7`, `?shot=loss&seed=7` — each shows a button to download the
canvas as a PNG (or press `S`).

## Source layout

- `game/src/cards.js` — factions and the 24-card pool
- `game/src/state.js` — match state, seeded shuffle, decks, log, stats
- `game/src/rules.js` — costs/combo, playing cards, spells, attacks, win check
- `game/src/ai.js` — the Warden's greedy brain and intent telegraph
- `game/src/render.js` — the 1280×800 canvas renderer (all screens)
- `game/src/input.js` — mouse hit-testing and keyboard
- `game/src/effects.js` — animation state and WebAudio sound
- `game/src/main.js` — boot, game flow, shot scenes, PNG download
- `main.ts` — harness entry: copies `game/` + `screenshots/`, writes the dossier
- `serve.ts` — tiny static server for local play

MIT licensed (see `LICENSE`).
