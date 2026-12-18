// cards.js — the card pool: four factions, their colours/glyphs, and every card definition.
// DOM-free so the rules and AI can be unit-tested in Node.

export const FACTIONS = {
  ember: { id: 'ember', name: 'Ember', glyph: '▲', shape: 'flame', color: '#ff7a2f', deep: '#7a2408', pale: '#ffd9b8' },
  tide:  { id: 'tide',  name: 'Tide',  glyph: '≈', shape: 'wave',  color: '#2fb7ff', deep: '#073a5e', pale: '#c4ecff' },
  thorn: { id: 'thorn', name: 'Thorn', glyph: '❧', shape: 'leaf',  color: '#4ade6a', deep: '#0d4a22', pale: '#cdf5d6' },
  star:  { id: 'star',  name: 'Star',  glyph: '★', shape: 'star',  color: '#ffd23f', deep: '#6b4d00', pale: '#fff0b8' },
};

export const KEYWORDS = {
  Guard:  'Enemies must attack this first.',
  Surge:  'Can attack the turn it is played.',
  Drain:  'Damage it deals heals your hero.',
  Pierce: 'Excess damage hits the enemy hero.',
};

// kind: 'creature' | 'spell'. Spells carry an `effect` the rules engine resolves:
//   damage  — deal `amount` to a chosen creature or hero
//   sweep   — deal `amount` to every enemy creature
//   renewal — heal your hero `amount`, draw `draw` cards
//   buff    — give a friendly creature +atk/+hp
const C = (id, name, faction, cost, atk, hp, keywords, text, art) =>
  ({ id, name, faction, cost, kind: 'creature', atk, hp, keywords, text, art });
const S = (id, name, faction, cost, effect, amount, text, art, extra = {}) =>
  ({ id, name, faction, cost, kind: 'spell', effect, amount, keywords: [], text, art, ...extra });

export const CARD_POOL = [
  // ---- Ember: fast, aggressive, Pierce ----
  C('cinder-imp',   'Cinder Imp',    'ember', 1, 2, 1, ['Surge'],          'Surge. A spark with opinions.', 1),
  C('ash-runner',   'Ash Runner',    'ember', 2, 3, 2, [],                 'Leaves only footprints and smoke.', 2),
  C('flame-lancer', 'Flame Lancer',  'ember', 3, 4, 2, ['Pierce'],         'Pierce. Its lance never cools.', 3),
  C('pyre-colossus','Pyre Colossus', 'ember', 6, 7, 6, ['Pierce'],         'Pierce. The mountain learned to walk.', 4),
  S('ember-bolt',   'Ember Bolt',    'ember', 2, 'damage', 3, 'Deal 3 damage to a creature or hero.', 5),
  S('wildfire',     'Wildfire',      'ember', 4, 'sweep',  2, 'Deal 2 damage to every enemy creature.', 6),

  // ---- Tide: sturdy Guards, healing and card draw ----
  C('mist-sprite',  'Mist Sprite',   'tide', 1, 1, 3, [],                 'Hard to hit, harder to hold.', 1),
  C('tide-knight',  'Tide Knight',   'tide', 3, 3, 4, ['Guard'],          'Guard. The reef stands with her.', 2),
  C('shellback',    'Shellback',     'tide', 4, 2, 7, ['Guard', 'Drain'], 'Guard, Drain. An island that bites back.', 3),
  C('leviathan',    'Deep Leviathan','tide', 6, 6, 8, ['Guard'],          'Guard. Older than the shoreline.', 4),
  S('renewal',      'Renewal',       'tide', 2, 'renewal', 5, 'Heal your hero for 5. Draw a card.', 5, { draw: 1 }),
  S('riptide',      'Riptide',       'tide', 3, 'damage', 2, 'Deal 2 damage to a creature or hero. Draw a card.', 6, { draw: 1 }),

  // ---- Thorn: growing walls and buffs ----
  C('thorn-cub',    'Thorn Cub',     'thorn', 1, 2, 2, [],                 'Cute. Then the thorns come out.', 1),
  C('briar-warden', 'Briar Warden',  'thorn', 3, 2, 5, ['Guard', 'Drain'], 'Guard, Drain. The hedge that heals.', 2),
  C('stag-of-dawn', 'Stag of Dawn',  'thorn', 4, 4, 5, ['Surge'],          'Surge. Antlers first, questions later.', 3),
  C('ancient-oak',  'Ancient Oak',   'thorn', 6, 5, 9, ['Guard'],          'Guard. It remembers every duel.', 4),
  S('regrowth',     'Regrowth',      'thorn', 2, 'buff', 2, 'Give a friendly creature +2/+2.', 5),
  S('seed-burst',   'Seed Burst',    'thorn', 3, 'renewal', 3, 'Heal your hero for 3. Draw a card.', 6, { draw: 1 }),

  // ---- Star: Drain, burst damage, big finishers ----
  C('star-acolyte', 'Star Acolyte',  'star', 2, 2, 3, ['Drain'],          'Drain. Borrows light, returns it warm.', 1),
  C('comet-rider',  'Comet Rider',   'star', 4, 5, 3, ['Surge', 'Pierce'],'Surge, Pierce. Arrives already leaving.', 2),
  C('moon-sentinel','Moon Sentinel', 'star', 5, 4, 6, ['Guard', 'Drain'], 'Guard, Drain. Watches so you can sleep.', 3),
  C('celestial-dragon','Celestial Dragon','star', 7, 8, 7, ['Surge'],    'Surge. The sky, briefly, has teeth.', 4),
  S('starfall',     'Starfall',      'star', 3, 'sweep', 2, 'Deal 2 damage to every enemy creature.', 5),
  S('blessing',     'Blessing',      'star', 2, 'buff', 3, 'Give a friendly creature +3/+3.', 6),
];

const byId = new Map(CARD_POOL.map((c) => [c.id, c]));
export function cardById(id) {
  const def = byId.get(id);
  if (!def) throw new Error(`unknown card id: ${id}`);
  return def;
}

// A 28-card deck: one of everything, plus a second copy of the cheap openers so
// early turns always have a play and faction combos come up often.
export function buildDeckList() {
  const list = CARD_POOL.map((c) => c.id);
  for (const id of ['cinder-imp', 'mist-sprite', 'thorn-cub', 'star-acolyte', 'ember-bolt', 'renewal']) {
    list.push(id);
  }
  return list; // 24 + 6 = 30 cards
}

export function factionOf(card) {
  return FACTIONS[card.faction];
}
