// render.js — the canvas renderer. The whole game is drawn on one 1280x800
// canvas: title screen, duelling table, win/loss screens, cards, heroes, log.
// drawScene returns hit-rects (for mouse input) and anchors (for effects).

import { FACTIONS, KEYWORDS } from './cards.js';
import { comboApplies, effectiveCost } from './rules.js';

export const VIEW = { w: 1280, h: 800 };
const SIDEBAR_X = 1032;
const BOARD_CARD = { w: 118, h: 144 };
const HAND_CARD = { w: 143, h: 190 };

const FONT = 'Georgia, "Times New Roman", serif';
const SANS = '"Trebuchet MS", Verdana, sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

function fitFont(ctx, text, maxWidth, base, weight = '700', family = SANS) {
  let size = base;
  ctx.font = `${weight} ${size}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && size > 9) {
    size -= 1;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

// ---- card art: original layered shapes per faction, varied by the card's art seed ----
function drawArt(ctx, x, y, w, h, card) {
  const f = FACTIONS[card.faction];
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, f.color);
  grad.addColorStop(1, f.deep);
  ctx.save();
  rr(ctx, x, y, w, h, 8);
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  // sun/moon disc behind the creature
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.arc(x + w * 0.72, y + h * 0.3, w * 0.2, 0, Math.PI * 2);
  ctx.fill();
  // rolling hills / ground
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.quadraticCurveTo(x + w * 0.3, y + h * 0.62, x + w * 0.55, y + h * 0.82);
  ctx.quadraticCurveTo(x + w * 0.8, y + h * 0.98, x + w, y + h * 0.8);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
  const cx = x + w / 2;
  const cy = y + h * 0.52;
  const s = Math.min(w, h);
  ctx.fillStyle = 'rgba(20,12,6,0.88)';
  ctx.strokeStyle = 'rgba(20,12,6,0.88)';
  if (card.kind === 'spell') {
    // spells: a radiant burst of the faction glyph
    ctx.font = `900 ${s * 0.62}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(f.glyph, cx, cy);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + card.art;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * s * 0.34, cy + Math.sin(a) * s * 0.34);
      ctx.lineTo(cx + Math.cos(a) * s * 0.46, cy + Math.sin(a) * s * 0.46);
      ctx.stroke();
    }
  } else if (f.shape === 'flame') {
    ctx.beginPath(); // flame body
    ctx.moveTo(cx, cy - s * 0.42);
    ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.05, cx + s * 0.26, cy + s * 0.28);
    ctx.quadraticCurveTo(cx + s * 0.14, cy + s * 0.44, cx, cy + s * 0.44);
    ctx.quadraticCurveTo(cx - s * 0.3, cy + s * 0.4, cx - s * 0.28, cy + s * 0.05);
    ctx.quadraticCurveTo(cx - s * 0.26, cy - s * 0.2, cx, cy - s * 0.42);
    ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.arc(cx, cy + s * 0.16, s * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (f.shape === 'wave') {
    ctx.lineWidth = s * 0.09;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const yy = cy - s * 0.22 + i * s * 0.22;
      ctx.moveTo(cx - s * 0.38, yy);
      ctx.quadraticCurveTo(cx - s * 0.19, yy - s * 0.16, cx, yy);
      ctx.quadraticCurveTo(cx + s * 0.19, yy + s * 0.16, cx + s * 0.38, yy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(cx + s * 0.26, cy - s * 0.34, s * 0.09, 0, Math.PI * 2); ctx.fill();
  } else if (f.shape === 'leaf') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.6 + card.art * 0.12);
    ctx.beginPath(); // leaf
    ctx.moveTo(0, -s * 0.44);
    ctx.quadraticCurveTo(s * 0.4, -s * 0.1, 0, s * 0.44);
    ctx.quadraticCurveTo(-s * 0.4, -s * 0.1, 0, -s * 0.44);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -s * 0.4); ctx.lineTo(0, s * 0.4); ctx.stroke();
    ctx.restore();
  } else { // star
    ctx.fillStyle = 'rgba(255,246,200,0.95)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s * 0.44 : s * 0.19;
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2 + card.art * 0.1;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  // eyes give creatures a face (spells skip them)
  if (card.kind === 'creature') {
    ctx.fillStyle = '#fff8e6';
    for (const dx of [-0.11, 0.11]) {
      ctx.beginPath(); ctx.arc(cx + dx * s, cy - s * 0.05, s * 0.055, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#1a1208';
    for (const dx of [-0.11, 0.11]) {
      ctx.beginPath(); ctx.arc(cx + dx * s, cy - s * 0.05, s * 0.026, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// One card face. opts: {selected, playable, dim, targetable, costShown, combo, exhausted, ready}
export function drawCard(ctx, x, y, w, h, card, opts = {}) {
  const f = FACTIONS[card.faction];
  const u = w / 150; // unit scale
  ctx.save();
  // shadow + body
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, x + 3, y + 5, w, h, 12 * u); ctx.fill();
  const body = ctx.createLinearGradient(x, y, x, y + h);
  body.addColorStop(0, '#2b2118');
  body.addColorStop(1, '#171008');
  ctx.fillStyle = body;
  rr(ctx, x, y, w, h, 12 * u); ctx.fill();
  ctx.lineWidth = opts.selected ? 4 : 2.5;
  ctx.strokeStyle = opts.selected ? '#ffd23f'
    : opts.targetable ? '#ff5252'
    : opts.playable ? '#7dff8a'
    : f.color;
  rr(ctx, x, y, w, h, 12 * u); ctx.stroke();
  if (opts.dim) { ctx.fillStyle = 'rgba(0,0,0,0.42)'; rr(ctx, x, y, w, h, 12 * u); ctx.fill(); }

  // name banner
  ctx.fillStyle = f.deep;
  rr(ctx, x + 4 * u, y + 4 * u, w - 8 * u, 30 * u, 8 * u); ctx.fill();
  ctx.fillStyle = '#fff6e0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  fitFont(ctx, card.name, w - 62 * u, 16.5 * u, '800');
  ctx.fillText(card.name, x + 34 * u, y + 20 * u);
  ctx.font = `900 ${17 * u}px ${FONT}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = f.pale;
  ctx.fillText(f.glyph, x + w - 9 * u, y + 20 * u);

  // cost gem
  const cost = opts.costShown ?? card.cost;
  ctx.beginPath();
  ctx.arc(x + 17 * u, y + 19 * u, 14 * u, 0, Math.PI * 2);
  ctx.fillStyle = opts.combo ? '#2ecc71' : '#1d6fd1';
  ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#cfe9ff'; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${17 * u}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(cost), x + 17 * u, y + 20 * u);
  if (opts.combo) {
    ctx.font = `800 ${10.5 * u}px ${SANS}`;
    ctx.fillStyle = '#7dff8a';
    ctx.fillText('COMBO −1', x + w / 2, y + 42 * u);
  }

  // art
  const artY = y + (opts.combo ? 50 : 40) * u;
  drawArt(ctx, x + 7 * u, artY, w - 14 * u, 62 * u, card);
  ctx.strokeStyle = 'rgba(255,220,150,0.5)';
  ctx.lineWidth = 1.5;
  rr(ctx, x + 7 * u, artY, w - 14 * u, 62 * u, 8 * u); ctx.stroke();

  // type line
  const typeY = artY + 74 * u;
  ctx.fillStyle = f.pale;
  ctx.font = `800 ${11.5 * u}px ${SANS}`;
  ctx.textAlign = 'center';
  const kw = card.keywords.length ? ` · ${card.keywords.join(' · ')}` : '';
  fitFont(ctx, `${f.glyph} ${f.name} ${card.kind === 'creature' ? 'Creature' : 'Spell'}${kw}`, w - 12 * u, 11.5 * u, '800');
  ctx.fillText(`${f.glyph} ${f.name} ${card.kind === 'creature' ? 'Creature' : 'Spell'}${kw}`, x + w / 2, typeY);

  // rules text
  ctx.fillStyle = '#f3e7cf';
  ctx.font = `${12 * u}px ${SANS}`;
  const lines = wrapText(ctx, card.text, w - 16 * u).slice(0, 3);
  lines.forEach((line, i) => ctx.fillText(line, x + w / 2, typeY + (15 + i * 14) * u));

  // attack / health badges
  if (card.kind === 'creature') {
    const by = y + h - 17 * u;
    badge(ctx, x + 18 * u, by, 15 * u, '#c0392b', '⚔', card.atk, u);
    const hurt = card.hp < card.maxHp;
    badge(ctx, x + w - 18 * u, by, 15 * u, hurt ? '#e67e22' : '#27ae60', '♥', card.hp, u);
    if (opts.ready) {
      ctx.fillStyle = '#7dff8a';
      ctx.font = `900 ${11 * u}px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('READY', x + w / 2, by + 1);
    } else if (opts.exhausted) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = `800 ${11 * u}px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('SPENT', x + w / 2, by + 1);
    }
  } else {
    ctx.fillStyle = f.color;
    ctx.font = `900 ${15 * u}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${f.glyph} ${f.glyph} ${f.glyph}`, x + w / 2, y + h - 16 * u);
  }
  ctx.restore();
}

function badge(ctx, cx, cy, r, color, icon, value, u) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#fff3d6'; ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${16 * u}px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(value), cx, cy + 1);
  ctx.font = `${11 * u}px ${SANS}`;
  ctx.fillText(icon, cx, cy - r - 6 * u);
}

export function drawCardBack(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, x + 3, y + 4, w, h, 10); ctx.fill();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#4a2c14'); g.addColorStop(1, '#241203');
  ctx.fillStyle = g;
  rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#d9a441';
  rr(ctx, x, y, w, h, 10); ctx.stroke();
  ctx.strokeStyle = 'rgba(217,164,65,0.4)';
  ctx.lineWidth = 1.5;
  rr(ctx, x + 7, y + 7, w - 14, h - 14, 7); ctx.stroke();
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 ${h * 0.34}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✦', x + w / 2, y + h / 2);
  ctx.restore();
}

function drawBackground(ctx) {
  const g = ctx.createRadialGradient(512, 400, 120, 512, 400, 900);
  g.addColorStop(0, '#3d5a43');
  g.addColorStop(0.55, '#274434');
  g.addColorStop(1, '#12241a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // felt rings + suit glyphs watermarked on the table
  ctx.strokeStyle = 'rgba(255,220,150,0.14)';
  ctx.lineWidth = 2;
  for (const r of [150, 240, 330]) {
    ctx.beginPath(); ctx.arc(512, 400, r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,220,150,0.07)';
  ctx.font = `900 150px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('▲ ≈ ❧ ★', 512, 400);
  // sidebar panel
  ctx.fillStyle = 'rgba(10,16,12,0.72)';
  ctx.fillRect(SIDEBAR_X, 0, VIEW.w - SIDEBAR_X, VIEW.h);
  ctx.fillStyle = 'rgba(217,164,65,0.7)';
  ctx.fillRect(SIDEBAR_X, 0, 2, VIEW.h);
}

function drawHeroPanel(ctx, x, y, hero, opts) {
  const w = 316; const h = 78;
  ctx.save();
  ctx.translate(opts.shake || 0, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  rr(ctx, x, y, w, h, 14); ctx.fill();
  ctx.lineWidth = opts.targetable ? 4 : 2;
  ctx.strokeStyle = opts.targetable ? '#ff5252' : opts.active ? '#ffd23f' : 'rgba(217,164,65,0.65)';
  rr(ctx, x, y, w, h, 14); ctx.stroke();
  // portrait medallion
  ctx.beginPath(); ctx.arc(x + 40, y + 39, 30, 0, Math.PI * 2);
  const pg = ctx.createRadialGradient(x + 32, y + 28, 6, x + 40, y + 39, 32);
  pg.addColorStop(0, opts.isPlayer ? '#ffb35c' : '#8e6cc8');
  pg.addColorStop(1, opts.isPlayer ? '#8a3c08' : '#2c1650');
  ctx.fillStyle = pg; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#ffe9b0'; ctx.stroke();
  ctx.fillStyle = '#fff8e6';
  ctx.font = `900 30px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(opts.isPlayer ? '☀' : '♞', x + 40, y + 41);
  // name + title
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff6e0';
  ctx.font = `900 24px ${FONT}`;
  ctx.fillText(hero.name, x + 82, y + 24);
  ctx.fillStyle = 'rgba(255,240,210,0.75)';
  ctx.font = `italic 14px ${FONT}`;
  ctx.fillText(hero.title, x + 82, y + 46);
  // life
  ctx.textAlign = 'right';
  ctx.fillStyle = hero.life <= 8 ? '#ff6b6b' : '#7dff8a';
  ctx.font = `900 34px ${SANS}`;
  ctx.fillText(`♥ ${hero.life}`, x + w - 14, y + 28);
  // energy gems
  ctx.textAlign = 'left';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.arc(x + 90 + i * 19, y + 64, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < hero.energy ? '#35a7ff' : i < hero.maxEnergy ? 'rgba(53,167,255,0.25)' : 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,230,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.fillStyle = '#cfe9ff';
  ctx.font = `800 15px ${SANS}`;
  ctx.fillText(`${hero.energy}/${hero.maxEnergy}`, x + 90 + 8 * 19 + 4, y + 65);
  ctx.restore();
  return { x, y, w, h };
}

function drawDeckPile(ctx, x, y, count, label) {
  drawCardBack(ctx, x, y, 58, 80);
  ctx.fillStyle = '#fff6e0';
  ctx.font = `900 20px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(count), x + 29, y + 96);
  ctx.font = `700 12px ${SANS}`;
  ctx.fillStyle = 'rgba(255,240,210,0.8)';
  ctx.fillText(label, x + 29, y + 114);
}

function drawButton(ctx, x, y, w, h, label, opts = {}) {
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (opts.disabled) { g.addColorStop(0, '#555'); g.addColorStop(1, '#333'); }
  else if (opts.primary) { g.addColorStop(0, '#ffb35c'); g.addColorStop(1, '#c25e10'); }
  else { g.addColorStop(0, '#3d5a43'); g.addColorStop(1, '#22382a'); }
  ctx.fillStyle = g;
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = opts.disabled ? '#777' : '#ffe9b0';
  rr(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.fillStyle = opts.disabled ? '#bbb' : '#fff8e6';
  ctx.font = `900 ${opts.fontSize || 21}px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  return { x, y, w, h };
}

function drawSidebar(ctx, state, ui, hits) {
  const x = SIDEBAR_X + 16;
  const w = VIEW.w - SIDEBAR_X - 32;
  let y = 18;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 21px ${FONT}`;
  ctx.fillText('EMBERFALL DUELS', x, y + 10);
  y += 34;
  // Warden intent telegraph
  ctx.fillStyle = 'rgba(142,108,200,0.22)';
  rr(ctx, x, y, w, 86, 10); ctx.fill();
  ctx.strokeStyle = '#8e6cc8'; ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, 86, 10); ctx.stroke();
  ctx.fillStyle = '#d9c8ff';
  ctx.font = `900 14px ${SANS}`;
  ctx.fillText('👁  WARDEN INTENT', x + 10, y + 16);
  ctx.fillStyle = '#f3eaff';
  ctx.font = `15px ${SANS}`;
  wrapText(ctx, state.intent || 'The Warden watches you.', w - 20)
    .slice(0, 3).forEach((line, i) => ctx.fillText(line, x + 10, y + 38 + i * 19));
  y += 98;
  // battle log
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 14px ${SANS}`;
  ctx.fillText('BATTLE LOG', x, y + 8);
  y += 20;
  ctx.font = `13.5px ${SANS}`;
  const logLines = [];
  for (const entry of state.log.slice(-9)) {
    for (const line of wrapText(ctx, entry.text, w - 6)) logLines.push({ line, kind: entry.kind });
  }
  for (const { line, kind } of logLines.slice(-11)) {
    ctx.fillStyle = kind === 'hurt' ? '#ff9d9d' : kind === 'heal' ? '#9dffb0'
      : kind === 'turn' ? '#ffd23f' : kind === 'foe' ? '#d9c8ff' : 'rgba(255,246,224,0.88)';
    ctx.fillText(line, x, y + 9);
    y += 18;
  }
  y = Math.max(y + 8, 468);
  // keyword legend
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 14px ${SANS}`;
  ctx.fillText('KEYWORDS', x, y + 8);
  y += 22;
  ctx.font = `13px ${SANS}`;
  for (const [kw, desc] of Object.entries(KEYWORDS)) {
    ctx.fillStyle = '#ffe9b0';
    ctx.font = `800 13px ${SANS}`;
    ctx.fillText(kw, x, y + 8);
    ctx.fillStyle = 'rgba(255,246,224,0.85)';
    ctx.font = `13px ${SANS}`;
    const lines = wrapText(ctx, desc, w - 62);
    lines.forEach((line, i) => ctx.fillText(line, x + 62, y + 8 + i * 16));
    y += Math.max(18, lines.length * 16 + 2);
  }
  y += 6;
  ctx.fillStyle = '#7dff8a';
  ctx.font = `800 13.5px ${SANS}`;
  wrapText(ctx, 'Combo: chain the same faction — the next card costs 1 less.', w)
    .forEach((line, i) => ctx.fillText(line, x, y + 8 + i * 17));
  y += 44;
  const canEnd = ui.screen === 'game' && state.phase === 'play' && state.active === 'player' && !ui.busy;
  const endRect = drawButton(ctx, x, 716, w, 52, state.active === 'player' ? 'END TURN  (E)' : 'WARDEN…',
    { primary: true, disabled: !canEnd, fontSize: 20 });
  hits.push({ kind: 'endTurn', ...endRect });
  const muteRect = drawButton(ctx, x, 668, w, 40, ui.muted ? '🔇  SOUND OFF' : '🔊  SOUND ON', { fontSize: 16 });
  hits.push({ kind: 'mute', ...muteRect });
}

// Board row: up to 4 creature slots centred in the main area.
function drawBoardRow(ctx, state, side, y, ui, effects, now, hits, anchors) {
  const hero = state.players[side];
  const gap = 16;
  const totalW = 4 * BOARD_CARD.w + 3 * gap;
  const startX = 512 - totalW / 2;
  for (let i = 0; i < 4; i++) {
    const x = startX + i * (BOARD_CARD.w + gap);
    ctx.strokeStyle = 'rgba(255,220,150,0.22)';
    ctx.lineWidth = 1.5;
    rr(ctx, x, y, BOARD_CARD.w, BOARD_CARD.h, 12); ctx.stroke();
  }
  hero.board.forEach((card, i) => {
    const x = startX + i * (BOARD_CARD.w + gap);
    const off = effects.cardOffset(card.uid, now);
    const scale = effects.cardScale(card.uid, now);
    const w = BOARD_CARD.w * scale;
    const h = BOARD_CARD.h * scale;
    const cx = x + BOARD_CARD.w / 2 + off.dx;
    const cy = y + BOARD_CARD.h / 2 + off.dy;
    const targetable = ui.targetUids?.has(card.uid);
    drawCard(ctx, cx - w / 2, cy - h / 2, w, h, card, {
      selected: ui.attackerUid === card.uid,
      targetable,
      ready: side === 'player' && state.active === 'player' && card.ready && !card.exhausted,
      exhausted: card.exhausted,
      dim: card.exhausted && side === 'player',
    });
    anchors.set(`card:${card.uid}`, { x: cx, y: cy });
    hits.push({ kind: 'boardCard', side, uid: card.uid, x, y, w: BOARD_CARD.w, h: BOARD_CARD.h });
  });
}

function drawTable(ctx, state, ui, effects, now) {
  const hits = [];
  const anchors = new Map();
  drawBackground(ctx);
  const player = state.players.player;
  const warden = state.players.warden;

  // header banner
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  rr(ctx, 332, 10, 360, 38, 19); ctx.fill();
  ctx.strokeStyle = 'rgba(217,164,65,0.8)'; ctx.lineWidth = 1.5;
  rr(ctx, 332, 10, 360, 38, 19); ctx.stroke();
  ctx.fillStyle = '#fff6e0';
  ctx.font = `900 19px ${FONT}`;
  const banner = state.phase === 'over' ? 'DUEL OVER'
    : state.active === 'player' ? `⚔  YOUR TURN ${state.turn}` : `♞  WARDEN'S TURN ${state.turn}`;
  ctx.fillText(banner, 512, 30);

  // Warden hero + hand backs + deck
  const wHero = drawHeroPanel(ctx, 24, 56, warden, {
    isPlayer: false, active: state.active === 'warden',
    targetable: ui.targetHero === 'warden', shake: effects.shakeOffset('warden', now),
  });
  hits.push({ kind: 'hero', side: 'warden', ...wHero });
  anchors.set('hero:warden', { x: wHero.x + wHero.w / 2, y: wHero.y + wHero.h / 2 });
  const backW = 52; const backH = 70;
  const handW = warden.hand.length * (backW + 8) - 8;
  warden.hand.forEach((card, i) => {
    drawCardBack(ctx, 700 - handW / 2 + i * (backW + 8), 50, backW, backH);
  });
  ctx.fillStyle = '#fff6e0';
  ctx.font = `800 14px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(`Warden's hand: ${warden.hand.length}`, 700, 132);
  drawDeckPile(ctx, 934, 44, warden.deck.length, 'WARDEN DECK');

  drawBoardRow(ctx, state, 'warden', 142, ui, effects, now, hits, anchors);

  // centre divider with combo indicator
  ctx.strokeStyle = 'rgba(217,164,65,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(30, 302); ctx.lineTo(994, 302); ctx.stroke();
  if (player.lastFaction && state.active === 'player') {
    const f = FACTIONS[player.lastFaction];
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    rr(ctx, 332, 286, 360, 32, 16); ctx.fill();
    ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 2;
    rr(ctx, 332, 286, 360, 32, 16); ctx.stroke();
    ctx.fillStyle = '#7dff8a';
    ctx.font = `900 16px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${f.glyph} COMBO: next ${f.name} card costs 1 less`, 512, 303);
  }

  drawBoardRow(ctx, state, 'player', 320, ui, effects, now, hits, anchors);

  // player hero + deck
  const pHero = drawHeroPanel(ctx, 24, 474, player, {
    isPlayer: true, active: state.active === 'player',
    targetable: ui.targetHero === 'player', shake: effects.shakeOffset('player', now),
  });
  hits.push({ kind: 'hero', side: 'player', ...pHero });
  anchors.set('hero:player', { x: pHero.x + pHero.w / 2, y: pHero.y + pHero.h / 2 });
  drawDeckPile(ctx, 934, 474, player.deck.length, 'YOUR DECK');
  ctx.fillStyle = 'rgba(255,246,224,0.85)';
  ctx.font = `800 14px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(`Discard: ${player.discard.length}`, 24, 578);
  ctx.fillText(`Warden discard: ${warden.discard.length}`, 24, 600);

  // player hand (face-up, readable) — lift selected / hovered cards
  const n = player.hand.length;
  const spacing = n <= 5 ? HAND_CARD.w + 14 : Math.min(HAND_CARD.w + 14, 700 / Math.max(1, n - 1));
  const totalHandW = n ? (n - 1) * spacing + HAND_CARD.w : 0;
  const handStartX = 512 - totalHandW / 2 + 60;
  player.hand.forEach((card, i) => {
    const selected = ui.selectedUid === card.uid;
    const hovered = ui.hoverUid === card.uid;
    const lift = selected ? 26 : hovered ? 12 : 0;
    const x = handStartX + i * spacing;
    const y = 556 - lift;
    const cost = effectiveCost(state, 'player', card);
    const playable = state.active === 'player' && state.phase === 'play' && cost <= player.energy;
    drawCard(ctx, x, y, HAND_CARD.w, HAND_CARD.h, card, {
      selected, playable, dim: !playable && state.active === 'player',
      costShown: cost, combo: comboApplies(state, 'player', card),
    });
    // keyboard number chip
    ctx.beginPath(); ctx.arc(x + HAND_CARD.w - 14, y + HAND_CARD.h - 14, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fill();
    ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = `900 14px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), x + HAND_CARD.w - 14, y + HAND_CARD.h - 13);
    anchors.set(`card:${card.uid}`, { x: x + HAND_CARD.w / 2, y: y + HAND_CARD.h / 2 });
    hits.push({ kind: 'handCard', uid: card.uid, x, y, w: HAND_CARD.w, h: HAND_CARD.h });
  });

  // hint / message bar
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(ctx, 180, 754, 664, 34, 17); ctx.fill();
  ctx.fillStyle = '#fff6e0';
  ctx.font = `700 15.5px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(ui.message || 'Click a card to play it · click a ready creature, then a target · E ends turn', 512, 772);

  drawSidebar(ctx, state, ui, hits);
  return { hits, anchors };
}

function drawTitle(ctx, ui) {
  const hits = [];
  const g = ctx.createRadialGradient(640, 330, 100, 640, 400, 950);
  g.addColorStop(0, '#4a2c14');
  g.addColorStop(0.55, '#241203');
  g.addColorStop(1, '#0d0602');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = 'rgba(255,210,63,0.08)';
  ctx.font = `900 300px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✦', 640, 330);
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 96px ${FONT}`;
  ctx.shadowColor = 'rgba(255,122,47,0.8)';
  ctx.shadowBlur = 34;
  ctx.fillText('EMBERFALL', 640, 118);
  ctx.fillText('DUELS', 640, 212);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `italic 26px ${FONT}`;
  ctx.fillText('Four suits. One gate. Out-duel the Warden.', 640, 272);

  // fanned preview cards
  const cards = ui.previewCards || [];
  cards.forEach((card, i) => {
    const angle = (i - (cards.length - 1) / 2) * 0.16;
    const cx = 640 + (i - (cards.length - 1) / 2) * 148;
    ctx.save();
    ctx.translate(cx, 452 + Math.abs(i - (cards.length - 1) / 2) * 14);
    ctx.rotate(angle);
    drawCard(ctx, -75, -100, 150, 200, card, {});
    ctx.restore();
  });

  const play = drawButton(ctx, 490, 596, 300, 66, '⚔  PLAY', { primary: true, fontSize: 30 });
  hits.push({ kind: 'play', ...play });

  ctx.fillStyle = 'rgba(255,246,224,0.92)';
  ctx.font = `17px ${SANS}`;
  ctx.textAlign = 'center';
  const how = [
    'Play creatures & spells with energy (grows each turn). Chain the same faction for a combo discount.',
    'Guard must be attacked first · Surge strikes at once · Drain heals you · Pierce spills onto the hero.',
    'The Warden (33 life) telegraphs its plan — read it, counter it, bring it to 0.',
    'Mouse or keys 1–7 + Enter · E ends turn · Esc deselects',
  ];
  how.forEach((line, i) => ctx.fillText(line, 640, 700 + i * 24));
  return { hits, anchors: new Map() };
}

function drawEndOverlay(ctx, state, ui, hits) {
  const won = state.winner === 'player';
  const draw = state.winner === 'draw';
  ctx.fillStyle = 'rgba(5,8,6,0.68)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const px = 340; const py = 196; const pw = 600; const ph = 392;
  ctx.fillStyle = 'rgba(20,14,8,0.96)';
  rr(ctx, px, py, pw, ph, 22); ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = won ? '#ffd23f' : draw ? '#c0c0c0' : '#8e6cc8';
  rr(ctx, px, py, pw, ph, 22); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 74px ${FONT}`;
  ctx.fillStyle = won ? '#ffd23f' : draw ? '#e8e8e8' : '#b79ced';
  ctx.shadowColor = won ? 'rgba(255,210,63,0.75)' : 'transparent';
  ctx.shadowBlur = won ? 30 : 0;
  ctx.fillText(won ? '🏆 VICTORY!' : draw ? 'A DRAW' : '💀 DEFEAT', 640, py + 78);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `italic 23px ${FONT}`;
  ctx.fillText(won ? 'The Warden bows. The gate is yours.'
    : draw ? 'Both heroes fall together.'
    : 'The Warden keeps the gate… this time.', 640, py + 140);
  // match stats
  const s = state.stats;
  const rows = [
    ['Turns played', String(state.turn)],
    ['Cards you played', String(s.cardsPlayed)],
    ['Damage dealt to the Warden', String(s.damageDealt)],
    ['Enemy creatures slain', String(s.creaturesSlain)],
    ['Your life remaining', String(Math.max(0, state.players.player.life))],
  ];
  ctx.font = `19px ${SANS}`;
  rows.forEach(([label, value], i) => {
    const y = py + 192 + i * 32;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,246,224,0.85)';
    ctx.fillText(label, px + 90, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23f';
    ctx.font = `900 21px ${SANS}`;
    ctx.fillText(value, px + pw - 90, y);
    ctx.font = `19px ${SANS}`;
  });
  const again = drawButton(ctx, 490, py + ph - 76, 300, 58, '↻  PLAY AGAIN', { primary: true, fontSize: 24 });
  hits.push({ kind: 'again', ...again });
}

// Main entry: draw the current screen; returns {hits, anchors} for input/effects.
export function drawScene(ctx, state, ui, effects, now = performance.now()) {
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  let result;
  if (ui.screen === 'title') {
    result = drawTitle(ctx, ui);
  } else {
    result = drawTable(ctx, state, ui, effects, now);
    if (state.phase === 'over') drawEndOverlay(ctx, state, ui, result.hits);
  }
  effects.drawOverlay(ctx, now);
  return result;
}
