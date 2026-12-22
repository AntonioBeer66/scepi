// SCEP Invaders : simulation seule (site/assets/js/invaders.js, script classique).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../site/assets/js/invaders.js", import.meta.url), "utf8");
const sandbox = vm.createContext({});
const before = Object.keys(sandbox);
vm.runInContext(source, sandbox);
assert.deepEqual(Object.keys(sandbox).filter((k) => !before.includes(k)), ["ScepInvaders"], "un seul nom global");
const { createState, step, seededRandom, STEP, SHIP_Y, W } = sandbox.ScepInvaders;

const NONE = { left: false, right: false, fire: false };
const run = (s, seconds, play) => {
  const seen = [];
  for (let t = 0; t < seconds && !s.over; t += STEP) {
    step(s, play ? play(s) : NONE, STEP);
    seen.push(...s.events.map((e) => e.type));
  }
  return seen;
};

// Joueur moyen : vise l'envahisseur le plus bas, s'écarte des tirs proches.
const player = (s) => {
  const x = s.player.x;
  const danger = s.bombs.find((b) => Math.abs(b.x - x) < 16 && b.y > SHIP_Y - 90 && b.y < SHIP_Y + 8);
  if (danger) {
    const right = x < 30 || (danger.x <= x && x < W - 30);
    return { left: !right, right, fire: true };
  }
  const prey = s.boss || s.invaders.reduce((a, b) => (!a || b.y > a.y ? b : a), null);
  const goal = prey ? prey.x + (s.boss ? 0 : s.dir * 6) : x;
  return { left: goal < x - 4, right: goal > x + 4, fire: true };
};

// Vague 1 gagnée, joueur immobile battu, sur plusieurs tirages.
let furthest = 0;
for (let seed = 1; seed <= 20; seed++) {
  const s = createState(seededRandom(seed));
  let limit = 180;
  while (s.wave === 1 && !s.over && limit-- > 0) run(s, 1, player);
  assert.ok(s.wave > 1, `graine ${seed} : vague 1 perdue`);
  if (seed <= 4) run(s, 240, player);
  furthest = Math.max(furthest, s.wave);

  const idle = createState(seededRandom(seed));
  run(idle, 600);
  assert.ok(idle.over, `graine ${seed} : le joueur immobile survit`);
}
assert.ok(furthest >= 5, `le premier boss se bat (vague ${furthest})`);

// Même graine, mêmes entrées : même partie.
const twins = [1, 2].map(() => {
  const s = createState(seededRandom(9));
  run(s, 40, player);
  return [s.score, s.wave, s.lives, s.invaders.length];
});
assert.deepEqual(twins[0], twins[1]);

// Quatre couleurs différentes : « Coinche ! », points doublés huit secondes.
{
  const s = createState(seededRandom(3));
  const give = (suit) => {
    s.drops.push({ x: s.player.x, y: SHIP_Y, suit });
    step(s, NONE, STEP);
  };
  ["h", "s", "d", "d"].forEach(give);
  assert.equal(s.coinche, 0, "deux carreaux ne font pas quatre couleurs");
  assert.equal(s.score, 50, "une couleur en double rapporte 50");
  give("c");
  assert.equal(s.coinche, 8);
  assert.ok(!s.suits.h && !s.suits.c, "la main repart de zéro");
  const v = s.invaders[s.invaders.length - 1];
  v.suit = null;
  s.shots.push({ x: v.x, y: v.y });
  step(s, NONE, STEP);
  assert.equal(s.score, 70, "10 points doublés");
  s.bombIn = 99;
  run(s, 8);
  assert.equal(s.coinche, 0);
}

// Les boucliers s'effritent ; un tir ennemi coûte une vie.
{
  const s = createState(seededRandom(4));
  const cells = s.shields.length;
  s.bombs.push({ x: 48, y: 338, vx: 0, vy: 120 });
  run(s, 0.2);
  assert.ok(s.shields.length < cells);
  s.bombs.push({ x: s.player.x, y: SHIP_Y - 12, vx: 0, vy: 120 });
  run(s, 0.2);
  assert.equal(s.lives, 2);
  assert.ok(s.player.down > 0);
}

// Un boss toutes les quatre vagues.
{
  const s = createState(seededRandom(5));
  const waves = [];
  while (waves.length < 8) {
    waves.push(Boolean(s.boss));
    s.invaders = [];
    s.boss = null;
    const now = s.wave;
    while (s.wave === now) step(s, NONE, STEP);
  }
  assert.deepEqual(waves, [false, false, false, true, false, false, false, true]);
}

console.log(`invaders : ok (jusqu'à la vague ${furthest})`);
