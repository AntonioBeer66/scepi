// Ressorts des cartes : même trajet à 60 et 120 images/s, départ en douceur,
// élan gardé quand la cible change, arrivée exacte.
//   node tests/coinche-mouvement.test.js
import assert from "assert";
import { createMotion } from "../src/coinche/client/mouvement.js";

const run = (hz, ms) => {
  const m = createMotion();
  const o = { x: 0 };
  m.glide(o, { x: 400 });
  for (let i = 0; i < Math.round((ms * hz) / 1000); i++) m.step(1000 / hz);
  return o.x;
};
assert.ok(Math.abs(run(60, 200) - run(120, 200)) < 1e-6, "indépendant de la fréquence");
assert.ok(run(120, 1000 / 120) < 5, "pas de saut à la première image");
assert.ok(run(60, 300) > 375 && run(60, 300) < 400, "presque arrivé en 0,3 s, sans dépasser");
assert.strictEqual(run(60, 2000), 400, "arrivée exacte");

const m = createMotion();
const o = { x: 0 };
m.glide(o, { x: 400 });
for (let i = 0; i < 6; i++) m.step(16);
const v = m.speed(o, "x");
m.glide(o, { x: 0 });
assert.ok(v > 500 && m.speed(o, "x") === v, "élan gardé");

const w = { x: 0 };
m.glide(w, { x: 100 }, 16, 50);
m.step(40);
m.glide(w, { x: 200 });
assert.strictEqual(w.x, 0, "attend son tour");
m.step(40);
assert.ok(w.x > 0, "puis part");

const r = { x: 0 };
createMotion(true).glide(r, { x: 9 }, 16, 500);
assert.strictEqual(r.x, 9, "mouvement réduit : instantané");
console.log("OK mouvement");
