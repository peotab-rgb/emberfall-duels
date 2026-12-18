// ai.js — the Warden's brain: a readable, counterable greedy opponent.
// It telegraphs its plan (intentFor), plays the most valuable cards it can
// afford (preferring faction combos), uses spells sensibly, and attacks for
// lethal, favourable trades, or face. DOM-free; used for both sides in tests.

import { opponentOf } from './state.js';
import {
  attack, attackTargets, canPlay, effectiveCost, needsTarget,
  playCard, readyAttackers, spellTargets,
} from './rules.js';

function creatureValue(c) {
  let v = c.atk * 2 + c.hp;
  if (c.keywords.includes('Guard')) v += 3;
  if (c.keywords.includes('Surge')) v += 2;
  if (c.keywords.includes('Drain')) v += 2;
  if (c.keywords.includes('Pierce')) v += 2;
  return v;
}

// Score a hand card as a play right now; -Infinity means "don't play it".
function playScore(state, side, card) {
  const me = state.players[side];
  const foe = state.players[opponentOf(side)];
  if (!canPlay(state, side, card).ok) return -Infinity;
  const cost = effectiveCost(state, side, card);
  let score = cost * 3; // prefer spending energy on big cards
  if (card.kind === 'creature') {
    score += creatureValue(card) * 0.6;
    if (me.board.length === 0) score += 4;
  } else if (card.effect === 'damage') {
    const kills = foe.board.filter((c) => c.hp <= card.amount);
    if (kills.length) score += 6 + Math.max(...kills.map(creatureValue)) * 0.5;
    else if (foe.life <= card.amount) score += 100; // lethal
    else if (card.draw) score += 3;
    else score -= 6; // hold removal until it kills something
  } else if (card.effect === 'sweep') {
    const hits = foe.board.filter((c) => c.hp <= card.amount).length;
    score += hits >= 2 ? 8 + hits * 3 : -8;
  } else if (card.effect === 'renewal') {
    score += me.life <= 14 ? 8 : me.life <= 22 ? 2 : -6;
    if (card.draw) score += 2;
  } else if (card.effect === 'buff') {
    if (!me.board.length) return -Infinity;
    score += 5 + Math.max(...me.board.map((c) => c.atk));
  }
  return score;
}

function bestSpellTarget(state, side, card) {
  const foeSide = opponentOf(side);
  const foe = state.players[foeSide];
  const targets = spellTargets(state, side, card);
  if (card.effect === 'buff') {
    const best = [...state.players[side].board].sort((a, b) => creatureValue(b) - creatureValue(a))[0];
    return targets.find((t) => t.uid === best?.uid) || null;
  }
  if (card.effect === 'damage') {
    if (foe.life <= card.amount) return { type: 'hero', side: foeSide };
    const kills = foe.board.filter((c) => c.hp <= card.amount)
      .sort((a, b) => creatureValue(b) - creatureValue(a));
    if (kills.length) return { type: 'creature', side: foeSide, uid: kills[0].uid };
    const biggest = [...foe.board].sort((a, b) => creatureValue(b) - creatureValue(a))[0];
    if (biggest && card.draw) return { type: 'creature', side: foeSide, uid: biggest.uid };
    return { type: 'hero', side: foeSide };
  }
  return null;
}

// One AI action (play a card OR make one attack). Returns its events, or null
// when the AI is done and the turn should pass. The UI calls this on a timer
// so each action animates; tests loop it to completion.
export function aiStep(state, side) {
  if (state.phase !== 'play' || state.active !== side) return null;
  const me = state.players[side];

  // 1) Play the best-scoring affordable card, if any is worth playing.
  const candidates = me.hand
    .map((card) => ({ card, score: playScore(state, side, card) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  if (candidates.length) {
    const { card } = candidates[0];
    const target = needsTarget(card) ? bestSpellTarget(state, side, card) : null;
    const result = playCard(state, side, card.uid, target);
    if (result.ok) return result.events;
  }

  // 2) Attack with each ready creature, best attacker first.
  const attackers = readyAttackers(state, side).sort((a, b) => b.atk - a.atk);
  if (attackers.length) {
    const attacker = attackers[0];
    const target = chooseAttackTarget(state, side, attacker);
    const result = attack(state, side, attacker.uid, target);
    if (result.ok) return result.events;
  }
  return null;
}

function chooseAttackTarget(state, side, attacker) {
  const foeSide = opponentOf(side);
  const foe = state.players[foeSide];
  const legal = attackTargets(state, side);
  const heroTarget = legal.find((t) => t.type === 'hero');
  const creatureTargets = legal.filter((t) => t.type === 'creature')
    .map((t) => ({ target: t, creature: foe.board.find((c) => c.uid === t.uid) }));

  if (heroTarget && foe.life <= attacker.atk) return heroTarget; // lethal
  // Favourable trade: kill a valuable creature and survive, or trade up.
  const goodTrade = creatureTargets
    .filter(({ creature }) => attacker.atk >= creature.hp &&
      (creature.atk < attacker.hp || creatureValue(creature) > creatureValue(attacker)))
    .sort((a, b) => creatureValue(b.creature) - creatureValue(a.creature))[0];
  if (goodTrade) return goodTrade.target;
  if (heroTarget) {
    // Race face unless a huge threat must be answered.
    const threat = creatureTargets.find(({ creature }) => creature.atk >= 6 && attacker.atk >= creature.hp);
    return threat ? threat.target : heroTarget;
  }
  // Forced into Guards: hit the one we can kill, else the weakest.
  const killable = creatureTargets.filter(({ creature }) => attacker.atk >= creature.hp)
    .sort((a, b) => creatureValue(b.creature) - creatureValue(a.creature))[0];
  if (killable) return killable.target;
  return creatureTargets.sort((a, b) => a.creature.hp - b.creature.hp)[0].target;
}

// The telegraph shown during the player's turn: what the Warden will likely do
// next, computed from its actual hand/board so the player can counter it
// (kill the Guard, hold removal, race, heal…).
export function intentFor(state, side = 'warden') {
  const me = state.players[side];
  const foe = state.players[opponentOf(side)];
  const parts = [];
  const nextEnergy = Math.min(8, me.maxEnergy + 1);
  const playable = me.hand
    .filter((c) => c.cost <= nextEnergy)
    .sort((a, b) => b.cost - a.cost)[0];
  if (playable) parts.push(`play ${playable.name} (${playable.cost})`);
  const boardDamage = me.board.reduce((sum, c) => sum + c.atk, 0);
  const guards = foe.board.filter((c) => c.keywords.includes('Guard'));
  if (boardDamage > 0) {
    parts.push(guards.length
      ? `attack your Guard (${boardDamage} dmg ready)`
      : `strike your hero for up to ${boardDamage}`);
  }
  if (!parts.length) parts.push('gather strength');
  return `Warden plans to ${parts.join(' and ')}.`;
}
