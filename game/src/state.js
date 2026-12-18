// state.js — match state: seeded randomness, heroes, decks, hands, boards, log, stats.
// DOM-free. The rules engine (rules.js) mutates this state; render.js only reads it.

import { buildDeckList, cardById } from './cards.js';

export const START_LIFE = 30;
export const MAX_ENERGY = 8;
export const BOARD_LIMIT = 4;
export const HAND_LIMIT = 7;
export const OPENING_HAND = 5;

// Small deterministic PRNG (mulberry32) so ?seed= screenshots and tests repeat exactly.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(items, rng) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

let nextUid = 1;
// A live card instance: the printed definition plus current stats and readiness.
export function instantiate(cardId) {
  const def = cardById(cardId);
  return {
    ...def,
    uid: nextUid++,
    hp: def.hp ?? 0,
    maxHp: def.hp ?? 0,
    atk: def.atk ?? 0,
    ready: false,      // may attack this turn (set at turn start, or by Surge)
    exhausted: false,  // already attacked this turn
    justPlayed: false, // for the slide-in animation
  };
}

function makeHero(id, name, title, deckIds) {
  return {
    id, name, title,
    life: START_LIFE, maxLife: START_LIFE,
    energy: 0, maxEnergy: 0,
    deck: deckIds, hand: [], board: [], discard: [],
    fatigue: 0,
    lastFaction: null, // faction of the last card played this turn (combo discount)
  };
}

export function createMatch(seed = 7) {
  const rng = makeRng(seed);
  const playerDeck = shuffled(buildDeckList(), rng).map(instantiate);
  const wardenDeck = shuffled(buildDeckList(), rng).map(instantiate);
  const state = {
    seed,
    rng,
    turn: 1,
    active: 'player',
    phase: 'play', // 'play' | 'over'
    winner: null,
    intent: '',    // telegraphed Warden plan, shown to the player
    log: [],
    players: {
      player: makeHero('player', 'You', 'the Emberfall duellist', playerDeck),
      warden: makeHero('warden', 'The Warden', 'keeper of the four suits', wardenDeck),
    },
    stats: { cardsPlayed: 0, damageDealt: 0, creaturesSlain: 0 },
  };
  drawCards(state, 'player', OPENING_HAND, { silent: true });
  drawCards(state, 'warden', OPENING_HAND, { silent: true });
  // The Warden goes second, so it starts with 3 bonus life (simulations
  // showed a ~60/40 first-player edge without compensation; an extra
  // opening card overcorrected to ~33/67).
  state.players.warden.life = START_LIFE + 3;
  state.players.warden.maxLife = START_LIFE + 3;
  beginTurn(state, 'player', { opening: true });
  addLog(state, 'The duel begins. Bring the Warden to 0 life!');
  return state;
}

export function opponentOf(side) {
  return side === 'player' ? 'warden' : 'player';
}

export function addLog(state, text, kind = 'info') {
  state.log.push({ text, kind, turn: state.turn });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

// Draw n cards; an empty deck deals escalating fatigue damage instead.
export function drawCards(state, side, n, opts = {}) {
  const hero = state.players[side];
  const drawn = [];
  for (let i = 0; i < n; i++) {
    if (hero.deck.length === 0) {
      hero.fatigue += 1;
      hero.life -= hero.fatigue;
      addLog(state, `${hero.name} has no cards left — fatigue ${hero.fatigue}!`, 'hurt');
      continue;
    }
    const card = hero.deck.pop();
    if (hero.hand.length >= HAND_LIMIT) {
      hero.discard.push(card);
      addLog(state, `${hero.name}'s hand is full — ${card.name} burns away.`, 'hurt');
    } else {
      hero.hand.push(card);
      drawn.push(card);
    }
  }
  if (!opts.silent && drawn.length && side === 'player') {
    addLog(state, `You draw ${drawn.map((c) => c.name).join(', ')}.`);
  }
  return drawn;
}

// Start-of-turn bookkeeping: grow + refill energy, ready creatures, draw (except turn 1).
export function beginTurn(state, side, opts = {}) {
  const hero = state.players[side];
  state.active = side;
  hero.maxEnergy = Math.min(MAX_ENERGY, hero.maxEnergy + 1);
  hero.energy = hero.maxEnergy;
  hero.lastFaction = null;
  for (const creature of hero.board) {
    creature.ready = true;
    creature.exhausted = false;
    creature.justPlayed = false;
  }
  if (!opts.opening) drawCards(state, side, 1);
}

export function heroSummary(hero) {
  return `${hero.name}: ${hero.life} life, ${hero.energy}/${hero.maxEnergy} energy, ` +
    `${hero.hand.length} in hand, ${hero.deck.length} in deck, ${hero.board.length} on board`;
}
