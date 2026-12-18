// rules.js — the rules engine: costs and the faction combo, playing cards, spell
// effects, attacks (Guard / Surge / Drain / Pierce), deaths, and the win check.
// Every mutating function returns a list of events the UI animates and logs.
// DOM-free.

import { BOARD_LIMIT, addLog, beginTurn, drawCards, opponentOf } from './state.js';

// Combo rule: chaining a card of the same faction as the previous card this
// turn makes it cost 1 less. This is the core "cards combine" decision.
export function comboApplies(state, side, card) {
  const hero = state.players[side];
  return hero.lastFaction !== null && hero.lastFaction === card.faction;
}

export function effectiveCost(state, side, card) {
  return Math.max(0, card.cost - (comboApplies(state, side, card) ? 1 : 0));
}

export function needsTarget(card) {
  return card.kind === 'spell' && (card.effect === 'damage' || card.effect === 'buff');
}

// Legal targets for a targeted spell. Damage may hit any creature or either
// hero; buff may only hit a friendly creature.
export function spellTargets(state, side, card) {
  const me = state.players[side];
  const foe = state.players[opponentOf(side)];
  if (card.effect === 'buff') return me.board.map((c) => ({ type: 'creature', side, uid: c.uid }));
  if (card.effect === 'damage') {
    return [
      ...foe.board.map((c) => ({ type: 'creature', side: opponentOf(side), uid: c.uid })),
      ...me.board.map((c) => ({ type: 'creature', side, uid: c.uid })),
      { type: 'hero', side: opponentOf(side) },
      { type: 'hero', side },
    ];
  }
  return [];
}

export function canPlay(state, side, card) {
  if (state.phase !== 'play' || state.active !== side) return { ok: false, reason: 'Not your turn.' };
  const hero = state.players[side];
  if (effectiveCost(state, side, card) > hero.energy) return { ok: false, reason: 'Not enough energy.' };
  if (card.kind === 'creature' && hero.board.length >= BOARD_LIMIT) {
    return { ok: false, reason: 'Your board is full (4 creatures).' };
  }
  if (needsTarget(card) && spellTargets(state, side, card).length === 0) {
    return { ok: false, reason: 'No legal target.' };
  }
  return { ok: true };
}

export function findCreature(state, side, uid) {
  return state.players[side].board.find((c) => c.uid === uid) || null;
}

function damageHero(state, side, amount, sourceSide, events) {
  const hero = state.players[side];
  hero.life -= amount;
  if (sourceSide === 'player' && side === 'warden') state.stats.damageDealt += amount;
  events.push({ type: 'heroDamage', side, amount, life: hero.life });
}

function damageCreature(state, side, creature, amount, events) {
  creature.hp -= amount;
  events.push({ type: 'creatureDamage', side, uid: creature.uid, amount, hp: creature.hp });
}

// Remove dead creatures to their owner's discard; returns how many died.
export function sweepDeaths(state, events) {
  let died = 0;
  for (const side of ['player', 'warden']) {
    const hero = state.players[side];
    const dead = hero.board.filter((c) => c.hp <= 0);
    hero.board = hero.board.filter((c) => c.hp > 0);
    for (const c of dead) {
      hero.discard.push(c);
      died += 1;
      if (side === 'warden') state.stats.creaturesSlain += 1;
      addLog(state, `${c.name} is destroyed.`, 'death');
      events.push({ type: 'death', side, uid: c.uid, name: c.name });
    }
  }
  return died;
}

export function checkWinner(state) {
  const p = state.players.player.life;
  const w = state.players.warden.life;
  if (p > 0 && w > 0) return null;
  state.phase = 'over';
  state.winner = p === w ? 'draw' : p > 0 ? 'player' : 'warden';
  addLog(state, state.winner === 'player' ? 'The Warden falls. You win!'
    : state.winner === 'warden' ? 'You fall. The Warden keeps the gate.'
    : 'Both heroes fall together. A draw.', 'end');
  return state.winner;
}

// Play a card from hand. `target` is required for targeted spells:
// { type: 'creature', side, uid } or { type: 'hero', side }.
export function playCard(state, side, uid, target = null) {
  const hero = state.players[side];
  const foeSide = opponentOf(side);
  const idx = hero.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return { ok: false, reason: 'Card not in hand.', events: [] };
  const card = hero.hand[idx];
  const legal = canPlay(state, side, card);
  if (!legal.ok) return { ok: false, reason: legal.reason, events: [] };
  if (needsTarget(card) && !target) return { ok: false, reason: 'Choose a target.', events: [] };

  const events = [];
  const cost = effectiveCost(state, side, card);
  const combo = comboApplies(state, side, card);
  hero.energy -= cost;
  hero.hand.splice(idx, 1);
  hero.lastFaction = card.faction;
  if (side === 'player') state.stats.cardsPlayed += 1;
  addLog(state, `${hero.name} plays ${card.name}${combo ? ' (combo −1)' : ''}.`, side === 'player' ? 'play' : 'foe');
  events.push({ type: 'play', side, uid: card.uid, name: card.name, combo });

  if (card.kind === 'creature') {
    card.hp = card.maxHp;
    card.ready = card.keywords.includes('Surge');
    card.exhausted = false;
    card.justPlayed = true;
    hero.board.push(card);
  } else {
    resolveSpell(state, side, card, target, events);
    hero.discard.push(card);
  }
  sweepDeaths(state, events);
  checkWinner(state);
  return { ok: true, events };
}

function resolveSpell(state, side, card, target, events) {
  const hero = state.players[side];
  const foeSide = opponentOf(side);
  const foe = state.players[foeSide];
  events.push({ type: 'spell', side, name: card.name, effect: card.effect });
  if (card.effect === 'damage') {
    if (target.type === 'hero') {
      damageHero(state, target.side, card.amount, side, events);
      addLog(state, `${card.name} hits ${state.players[target.side].name} for ${card.amount}.`, 'hurt');
    } else {
      const victim = findCreature(state, target.side, target.uid);
      if (victim) {
        damageCreature(state, target.side, victim, card.amount, events);
        addLog(state, `${card.name} hits ${victim.name} for ${card.amount}.`, 'hurt');
      }
    }
  } else if (card.effect === 'sweep') {
    for (const victim of [...foe.board]) damageCreature(state, foeSide, victim, card.amount, events);
    addLog(state, `${card.name} scorches every enemy creature for ${card.amount}.`, 'hurt');
  } else if (card.effect === 'renewal') {
    hero.life = Math.min(hero.maxLife, hero.life + card.amount);
    events.push({ type: 'heal', side, amount: card.amount, life: hero.life });
    addLog(state, `${hero.name} heals ${card.amount} life.`, 'heal');
  } else if (card.effect === 'buff') {
    const ally = findCreature(state, side, target.uid);
    if (ally) {
      ally.atk += card.amount;
      ally.hp += card.amount;
      ally.maxHp += card.amount;
      events.push({ type: 'buff', side, uid: ally.uid, amount: card.amount });
      addLog(state, `${ally.name} grows +${card.amount}/+${card.amount}.`, 'heal');
    }
  }
  if (card.draw) drawCards(state, side, card.draw);
}

// Creatures that may attack right now.
export function readyAttackers(state, side) {
  return state.players[side].board.filter((c) => c.ready && !c.exhausted && c.atk > 0);
}

// Legal attack targets. Guard creatures must be attacked before anything else.
export function attackTargets(state, side) {
  const foeSide = opponentOf(side);
  const foe = state.players[foeSide];
  const guards = foe.board.filter((c) => c.keywords.includes('Guard'));
  if (guards.length) return guards.map((c) => ({ type: 'creature', side: foeSide, uid: c.uid }));
  return [
    ...foe.board.map((c) => ({ type: 'creature', side: foeSide, uid: c.uid })),
    { type: 'hero', side: foeSide },
  ];
}

export function attack(state, side, attackerUid, target) {
  const foeSide = opponentOf(side);
  const attacker = findCreature(state, side, attackerUid);
  if (!attacker || !attacker.ready || attacker.exhausted) {
    return { ok: false, reason: 'That creature cannot attack.', events: [] };
  }
  const legal = attackTargets(state, side);
  const isLegal = legal.some((t) => t.type === target.type && t.side === target.side && t.uid === target.uid);
  if (!isLegal) return { ok: false, reason: 'A Guard creature must be attacked first.', events: [] };

  const events = [{ type: 'attack', side, uid: attackerUid, target }];
  attacker.exhausted = true;
  const hero = state.players[side];

  if (target.type === 'hero') {
    damageHero(state, foeSide, attacker.atk, side, events);
    addLog(state, `${attacker.name} strikes ${state.players[foeSide].name} for ${attacker.atk}.`, 'hurt');
    if (attacker.keywords.includes('Drain')) healHero(state, side, attacker.atk, events);
  } else {
    const defender = findCreature(state, foeSide, target.uid);
    const excess = attacker.atk - defender.hp;
    damageCreature(state, foeSide, defender, attacker.atk, events);
    damageCreature(state, side, attacker, defender.atk, events); // defender strikes back
    addLog(state, `${attacker.name} attacks ${defender.name} (${attacker.atk} vs ${defender.atk}).`, 'fight');
    if (attacker.keywords.includes('Drain')) healHero(state, side, attacker.atk, events);
    if (attacker.keywords.includes('Pierce') && excess > 0) {
      damageHero(state, foeSide, excess, side, events);
      addLog(state, `Pierce: ${excess} damage spills onto ${state.players[foeSide].name}.`, 'hurt');
    }
  }
  sweepDeaths(state, events);
  checkWinner(state);
  return { ok: true, events };
}

function healHero(state, side, amount, events) {
  const hero = state.players[side];
  const healed = Math.min(amount, hero.maxLife - hero.life);
  if (healed <= 0) return;
  hero.life += healed;
  events.push({ type: 'heal', side, amount: healed, life: hero.life });
  addLog(state, `Drain heals ${hero.name} for ${healed}.`, 'heal');
}

export function endTurn(state, side) {
  if (state.phase !== 'play') return { ok: false, events: [] };
  const next = opponentOf(side);
  if (next === 'player') state.turn += 1;
  addLog(state, side === 'player' ? "— Warden's turn —" : `— Your turn ${state.turn} —`, 'turn');
  beginTurn(state, next);
  checkWinner(state); // fatigue on draw can end the game
  return { ok: true, events: [{ type: 'turn', side: next }] };
}
