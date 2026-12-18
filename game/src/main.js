// main.js — boot and game flow: title screen, player actions, the Warden's
// animated turn, win/loss, and deterministic ?shot= scenes for screenshots.
// In shot mode the scene is drawn once (settled) and an HTML button above the
// canvas downloads it as a PNG; normal play has no download button.

import { cardById } from './cards.js';
import { addLog, createMatch, instantiate } from './state.js';
import {
  attack, attackTargets, canPlay, endTurn, needsTarget, playCard, spellTargets,
} from './rules.js';
import { aiStep, intentFor } from './ai.js';
import { VIEW, drawScene } from './render.js';
import { Effects, Sound } from './effects.js';
import { attachInput } from './input.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.w;   // exactly 1280
canvas.height = VIEW.h;  // exactly 800
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);
const SHOT_FILES = { table: '1-table.png', title: '2-title.png', win: '3-win.png', loss: '4-loss.png' };

let state = createMatch(seed);
const effects = new Effects();
const ui = {
  screen: 'title',
  selectedUid: null,   // hand card selected (awaiting Enter / second click / target)
  attackerUid: null,   // board creature selected to attack
  hoverUid: null,
  targetUids: new Set(),
  targetHero: null,
  message: '',
  muted: false,
  busy: false,         // true during the Warden's animated turn
  previewCards: ['pyre-colossus', 'leviathan', 'celestial-dragon', 'ancient-oak', 'comet-rider']
    .map((id) => instantiate(id)),
};
let lastHits = [];
let lastAnchors = new Map();

function refreshTargets() {
  ui.targetUids = new Set();
  ui.targetHero = null;
  if (ui.attackerUid) {
    for (const t of attackTargets(state, 'player')) {
      if (t.type === 'creature') ui.targetUids.add(t.uid);
      else ui.targetHero = t.side;
    }
  } else if (ui.selectedUid) {
    const card = state.players.player.hand.find((c) => c.uid === ui.selectedUid);
    if (card && needsTarget(card)) {
      for (const t of spellTargets(state, 'player', card)) {
        if (t.type === 'creature') ui.targetUids.add(t.uid);
        else if (t.side === 'warden') ui.targetHero = 'warden';
        else ui.targetHero = 'player';
      }
    }
  }
}

function setMessage(text) { ui.message = text; }

function anchorFor(key, fallback = { x: 512, y: 400 }) {
  return lastAnchors.get(key) || fallback;
}

// Turn rules events into sound, floaters, shakes and lunges.
function animateEvents(events, anchorsBefore) {
  for (const ev of events) {
    if (ev.type === 'play') { Sound.play(); effects.pop(ev.uid); }
    else if (ev.type === 'spell') Sound.spell();
    else if (ev.type === 'attack') {
      Sound.attack();
      const from = anchorsBefore.get(`card:${ev.uid}`) || { x: 512, y: 440 };
      const toKey = ev.target.type === 'hero' ? `hero:${ev.target.side}` : `card:${ev.target.uid}`;
      const to = anchorsBefore.get(toKey) || { x: 512, y: 240 };
      effects.lunge(ev.uid, (to.x - from.x) * 0.45, (to.y - from.y) * 0.45);
    } else if (ev.type === 'heroDamage') {
      Sound.hurt();
      effects.shake(ev.side);
      const a = anchorsBefore.get(`hero:${ev.side}`) || { x: 180, y: 100 };
      effects.floater(a.x, a.y - 30, `-${ev.amount}`, '#ff6b6b');
    } else if (ev.type === 'creatureDamage') {
      const a = anchorsBefore.get(`card:${ev.uid}`);
      if (a) effects.floater(a.x, a.y - 60, `-${ev.amount}`, '#ffb35c');
    } else if (ev.type === 'heal') {
      Sound.heal();
      const a = anchorsBefore.get(`hero:${ev.side}`) || { x: 180, y: 560 };
      effects.floater(a.x, a.y - 30, `+${ev.amount}`, '#7dff8a');
    } else if (ev.type === 'buff') {
      Sound.heal();
      const a = anchorsBefore.get(`card:${ev.uid}`);
      if (a) effects.floater(a.x, a.y - 60, `+${ev.amount}/+${ev.amount}`, '#7dff8a');
    } else if (ev.type === 'death') Sound.death();
  }
}

function afterAction() {
  ui.selectedUid = null;
  ui.attackerUid = null;
  refreshTargets();
  if (state.phase === 'over') {
    ui.busy = false;
    if (state.winner === 'player') { Sound.win(); effects.confetti(VIEW.w); }
    else if (state.winner === 'warden') Sound.lose();
    setMessage(state.winner === 'player' ? 'Victory! Play again?' : 'Defeat. Play again?');
  }
}

function tryPlaySelected(target = null) {
  const card = state.players.player.hand.find((c) => c.uid === ui.selectedUid);
  if (!card) return;
  const legal = canPlay(state, 'player', card);
  if (!legal.ok) { setMessage(legal.reason); Sound.hurt(); return; }
  if (needsTarget(card) && !target) {
    setMessage(`${card.name}: now click a glowing target.`);
    refreshTargets();
    return;
  }
  const anchorsBefore = lastAnchors;
  const result = playCard(state, 'player', card.uid, target);
  if (!result.ok) { setMessage(result.reason); return; }
  animateEvents(result.events, anchorsBefore);
  setMessage('');
  afterAction();
}

function tryAttack(target) {
  const anchorsBefore = lastAnchors;
  const result = attack(state, 'player', ui.attackerUid, target);
  if (!result.ok) { setMessage(result.reason); Sound.hurt(); return; }
  animateEvents(result.events, anchorsBefore);
  setMessage('');
  afterAction();
}

function playerEndTurn() {
  if (ui.busy || state.phase !== 'play' || state.active !== 'player') return;
  ui.selectedUid = null;
  ui.attackerUid = null;
  refreshTargets();
  endTurn(state, 'player');
  Sound.turn();
  if (state.phase === 'over') { afterAction(); return; }
  ui.busy = true;
  setMessage('The Warden is thinking…');
  setTimeout(wardenStep, 800);
}

function wardenStep() {
  if (state.phase === 'over') { afterAction(); return; }
  const anchorsBefore = lastAnchors;
  const events = aiStep(state, 'warden');
  if (events) {
    animateEvents(events, anchorsBefore);
    if (state.phase === 'over') { afterAction(); return; }
    setTimeout(wardenStep, 850);
    return;
  }
  endTurn(state, 'warden');
  ui.busy = false;
  Sound.turn();
  state.intent = intentFor(state, 'warden');
  setMessage(`Your turn ${state.turn}. ${state.intent}`);
  if (state.phase === 'over') afterAction();
}

function newGame() {
  state = createMatch(Math.floor(Math.random() * 1e9));
  ui.screen = 'game';
  ui.busy = false;
  ui.selectedUid = null;
  ui.attackerUid = null;
  state.intent = intentFor(state, 'warden');
  setMessage('Your turn. Play a card, then attack. Chain factions for combos!');
  refreshTargets();
}

function onClick(hit) {
  Sound.ensure();
  if (!hit) { ui.selectedUid = null; ui.attackerUid = null; refreshTargets(); return; }
  if (hit.kind === 'play' || hit.kind === 'again') { Sound.click(); newGame(); return; }
  if (hit.kind === 'mute') {
    ui.muted = !ui.muted;
    Sound.muted = ui.muted;
    return;
  }
  if (ui.screen !== 'game' || state.phase !== 'play' || ui.busy || state.active !== 'player') return;
  if (hit.kind === 'endTurn') { playerEndTurn(); return; }

  // Resolving a pending attack / targeted spell takes priority.
  if (ui.attackerUid && (hit.kind === 'boardCard' || hit.kind === 'hero')) {
    const target = hit.kind === 'hero'
      ? { type: 'hero', side: hit.side }
      : { type: 'creature', side: hit.side, uid: hit.uid };
    if (target.side === 'warden') { tryAttack(target); return; }
  }
  if (ui.selectedUid && (hit.kind === 'boardCard' || hit.kind === 'hero')) {
    const card = state.players.player.hand.find((c) => c.uid === ui.selectedUid);
    if (card && needsTarget(card)) {
      const target = hit.kind === 'hero'
        ? { type: 'hero', side: hit.side }
        : { type: 'creature', side: hit.side, uid: hit.uid };
      const legal = spellTargets(state, 'player', card)
        .some((t) => t.type === target.type && t.side === target.side && t.uid === target.uid);
      if (legal) { tryPlaySelected(target); return; }
    }
  }

  if (hit.kind === 'handCard') {
    if (ui.selectedUid === hit.uid) { tryPlaySelected(); return; } // second click plays
    ui.selectedUid = hit.uid;
    ui.attackerUid = null;
    const card = state.players.player.hand.find((c) => c.uid === hit.uid);
    setMessage(card ? `${card.name} selected — click again or press Enter to play.` : '');
    Sound.click();
    refreshTargets();
    return;
  }
  if (hit.kind === 'boardCard' && hit.side === 'player') {
    const creature = state.players.player.board.find((c) => c.uid === hit.uid);
    if (creature && creature.ready && !creature.exhausted) {
      ui.attackerUid = hit.uid;
      ui.selectedUid = null;
      setMessage(`${creature.name} ready — click a glowing enemy to attack.`);
      Sound.click();
    } else if (creature) {
      setMessage(creature.exhausted ? `${creature.name} has already attacked.` : `${creature.name} cannot attack yet (no Surge).`);
    }
    refreshTargets();
  }
}

function onKey(key) {
  if (shot && (key === 's' || key === 'S')) { downloadShot(); return; }
  if (key === 'm' || key === 'M') { ui.muted = !ui.muted; Sound.muted = ui.muted; return; }
  if (ui.screen === 'title' && (key === 'Enter' || key === ' ')) { newGame(); return; }
  if (state.phase === 'over' && key === 'Enter') { newGame(); return; }
  if (ui.screen !== 'game' || ui.busy || state.active !== 'player') return;
  if (key >= '1' && key <= '7') {
    const card = state.players.player.hand[Number(key) - 1];
    if (card) {
      ui.selectedUid = card.uid;
      ui.attackerUid = null;
      setMessage(`${card.name} selected — Enter to play.`);
      refreshTargets();
    }
  } else if (key === 'Enter') {
    if (ui.selectedUid) tryPlaySelected();
  } else if (key === 'e' || key === 'E') {
    playerEndTurn();
  } else if (key === 'Escape') {
    ui.selectedUid = null;
    ui.attackerUid = null;
    setMessage('');
    refreshTargets();
  }
}

function onHover(hit) {
  ui.hoverUid = hit && hit.kind === 'handCard' ? hit.uid : null;
}

// ---- deterministic shot scenes ----
function placeOnBoard(side, cardId, opts = {}) {
  const card = instantiate(cardId);
  if (opts.hp !== undefined) card.hp = opts.hp;
  if (opts.atk !== undefined) card.atk = opts.atk;
  card.ready = !!opts.ready;
  card.exhausted = !!opts.exhausted;
  state.players[side].board.push(card);
  return card;
}

function stageTable() {
  state = createMatch(seed);
  ui.screen = 'game';
  state.turn = 6;
  state.active = 'player';
  const p = state.players.player;
  const w = state.players.warden;
  p.life = 22; p.energy = 5; p.maxEnergy = 6;
  w.life = 17; w.energy = 2; w.maxEnergy = 6;
  p.deck = p.deck.slice(0, 16);
  w.deck = w.deck.slice(0, 15);
  p.discard = [instantiate('cinder-imp'), instantiate('ember-bolt'), instantiate('thorn-cub')];
  w.discard = [instantiate('mist-sprite'), instantiate('starfall')];
  // boards: Guards, a ready attacker, a spent Drain creature, damaged values
  placeOnBoard('warden', 'tide-knight', { hp: 2 });
  placeOnBoard('warden', 'flame-lancer', {});
  placeOnBoard('warden', 'shellback', { hp: 5 });
  placeOnBoard('player', 'briar-warden', { hp: 4, ready: true });
  placeOnBoard('player', 'stag-of-dawn', { ready: true });
  placeOnBoard('player', 'star-acolyte', { exhausted: true });
  // readable hand with a live Ember combo on the Lancer
  p.hand = ['flame-lancer', 'tide-knight', 'starfall', 'blessing', 'ancient-oak'].map(instantiate);
  w.hand = ['ember-bolt', 'moon-sentinel', 'renewal', 'comet-rider'].map(instantiate);
  p.lastFaction = 'ember';
  state.log = [];
  addLog(state, '— Your turn 6 —', 'turn');
  addLog(state, 'The Warden plays Shellback.', 'foe');
  addLog(state, 'Flame Lancer strikes You for 4.', 'hurt');
  addLog(state, 'You play Cinder Imp (combo −1).', 'play');
  addLog(state, 'Stag of Dawn attacks Tide Knight (4 vs 3).', 'fight');
  addLog(state, 'Drain heals You for 2.', 'heal');
  state.intent = intentFor(state, 'warden');
  state.stats = { cardsPlayed: 9, damageDealt: 13, creaturesSlain: 3 };
  setMessage('Combo live: Flame Lancer costs 2. Click a card, then a target — E ends turn.');
  refreshTargets();
}

function stageShot() {
  if (shot === 'title') {
    ui.screen = 'title';
  } else if (shot === 'table') {
    stageTable();
  } else if (shot === 'win' || shot === 'loss') {
    stageTable();
    state.phase = 'over';
    if (shot === 'win') {
      state.winner = 'player';
      state.players.warden.life = 0;
      state.players.player.life = 14;
      state.stats = { cardsPlayed: 14, damageDealt: 30, creaturesSlain: 6 };
      effects.confetti(VIEW.w);
      // settle confetti across the frame deterministically for the still shot
      effects.particles.forEach((p, i) => { p.y = (i * 53) % 720; p.x = (i * 97) % 1240 + 20; });
    } else {
      state.winner = 'warden';
      state.players.player.life = 0;
      state.players.warden.life = 9;
      state.stats = { cardsPlayed: 11, damageDealt: 21, creaturesSlain: 4 };
    }
  }
  // draw once: a settled scene with no timers changing it
  const result = drawScene(ctx, state, ui, effects, performance.now());
  lastHits = result.hits;
  lastAnchors = result.anchors;
  showDownloadButton();
}

function downloadShot() {
  const filename = SHOT_FILES[shot] || 'shot.png';
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, 'image/png');
}

function showDownloadButton() {
  const btn = document.createElement('button');
  btn.id = 'shot-download';
  btn.textContent = `⬇ Download ${SHOT_FILES[shot] || 'shot.png'}`;
  btn.addEventListener('click', downloadShot);
  document.body.appendChild(btn);
}

// ---- boot ----
attachInput(canvas, () => lastHits, { onClick, onHover, onKey });
if (shot && SHOT_FILES[shot]) {
  stageShot();
} else {
  ui.screen = 'title';
  const frame = (now) => {
    const result = drawScene(ctx, state, ui, effects, now);
    lastHits = result.hits;
    lastAnchors = result.anchors;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
