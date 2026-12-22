// « Qui commence ? » : le tirage est juste, et le script se lit sur Chrome 70.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const code = fs.readFileSync("site/assets/js/qui-commence.js", "utf8");
const ctx = vm.createContext({ crypto: webcrypto });
vm.runInContext(code, ctx);
const { tirage, hasard, possible } = ctx.QuiCommence;

// mulberry32 : suite reproductible, le test ne peut pas échouer par malchance.
let s = 42;
const rand = (n) => {
  s = (s + 0x6d2b79f5) | 0;
  let x = Math.imul(s ^ (s >>> 15), 1 | s);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return Math.floor((((x ^ (x >>> 14)) >>> 0) / 2 ** 32) * n);
};
const trie = (a) => [...a].sort((x, y) => x - y);

for (let n = 2; n <= 20; n++) {
  const ids = Array.from({ length: n }, (_, i) => 100 + i * 7);
  const avant = [...ids];
  for (let k = 0; k < 50; k++) {
    assert.ok(ids.includes(tirage(ids, "un", rand).gagnant));
    assert.deepEqual(trie(tirage(ids, "ordre", rand).ordre), ids);
    const eq = tirage(ids, "equipes", rand);
    if (n < 4 || n % 2) assert.equal(eq, null);
    else {
      assert.equal(eq.equipes[0].length, eq.equipes[1].length);
      assert.deepEqual(trie([...eq.equipes[0], ...eq.equipes[1]]), ids);
    }
  }
  assert.deepEqual(ids, avant, "la liste reçue n'est pas modifiée");
}
assert.equal(possible(1, "un"), false);
assert.equal(tirage([1], "ordre", rand), null);

// À peu près uniforme : gagnant, place de chacun, équipe de chacun.
const N = 30000;
const ids = [0, 1, 2, 3, 4, 5];
const gagne = ids.map(() => 0), place = ids.map(() => ids.map(() => 0)), enA = ids.map(() => 0);
for (let k = 0; k < N; k++) {
  gagne[tirage(ids, "un", rand).gagnant]++;
  tirage(ids, "ordre", rand).ordre.forEach((id, i) => place[id][i]++);
  tirage(ids, "equipes", rand).equipes[0].forEach((id) => enA[id]++);
}
const proche = (x, p) => assert.ok(Math.abs(x / N - p) < 0.012, `${x / N} loin de ${p}`);
gagne.forEach((x) => proche(x, 1 / 6));
place.flat().forEach((x) => proche(x, 1 / 6));
enA.forEach((x) => proche(x, 1 / 2));

// hasard : bornes, et rejet des valeurs qui fausseraient le modulo.
for (let k = 0; k < 2000; k++) assert.ok(hasard(3) >= 0 && hasard(3) < 3);
const suite = [4294967295, 5];
const faux = vm.createContext({ crypto: { getRandomValues: (a) => (a[0] = suite.shift()) } });
vm.runInContext(code, faux);
assert.equal(faux.QuiCommence.hasard(3), 2, "4294967295 est rejeté, 5 % 3 = 2");

const nu = code.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "");
for (const re of [/\?\.(?!\d)/, /\?\?/, /\.at\(/, /replaceAll/, /structuredClone/, /Object\.hasOwn/, /globalThis/, /\.flat(Map)?\(/, /replaceChildren/])
  assert.ok(!re.test(nu), `${re} absent des vieux téléphones`);
console.log("qui-commence.test.js : OK");
