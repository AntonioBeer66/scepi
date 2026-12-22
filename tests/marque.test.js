// Feuille de marque (site/assets/js/marque.js) : mêmes points que le moteur
// pour chaque contrat, totaux, annulation et mémoire abîmée. Node seul.
//   node tests/marque.test.js
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import * as engine from "../src/coinche/engine.js";

const { Marque } = vm.runInNewContext(fs.readFileSync("site/assets/js/marque.js", "utf8") + ";({ Marque })");
const json = (v) => JSON.parse(JSON.stringify(v)); // objets d'un autre contexte
const { contratReussi } = engine;

const MONTANTS = { capot: 250, capotb: 270, generale: engine.GENERALE, generaleb: engine.GENERALE_BELOTE };
const contrats = [80, 90, 100, 110, 120, 130, 140, 150, 160, ...Object.keys(MONTANTS)];
let cas = 0;
for (const c of contrats)
  for (const p of [0, 1]) {
    const montant = MONTANTS[c] || c;
    const contrat = { type: engine.bidType(montant), montant, equipePreneur: p, preneur: p, atout: "H" };
    assert.equal(Marque.valeur(c), engine.contractValue(contrat), `valeur ${c}`);
    for (const belote of [false, true])
      for (let points = 0; points <= 162; points++)
        for (const plis of [0, 7, 8]) {
          const pointsPlis = p ? [162 - points, points] : [points, 162 - points];
          const plisGagnes = p ? [8 - plis, plis] : [plis, 8 - plis];
          const plisSiege = p ? [8 - plis, plis, 0, 0] : [plis, 8 - plis, 0, 0];
          const attendu = contratReussi(contrat, pointsPlis, plisGagnes, belote, plisSiege);
          const r = Marque.reussi(c, points, belote, plis);
          assert.equal(r, attendu, `${c}, ${points} points, belote ${belote}, ${plis} plis`);
          for (const m of [1, 2, 4]) {
            const scores = [0, 0];
            scores[attendu ? p : 1 - p] = (attendu ? engine.contractValue(contrat) : 160) * m; // computeScore
            assert.deepEqual(json(Marque.gain({ p, c, a: "H", m, r })), scores);
            cas++;
          }
        }
  }

// Totaux : fin à la première donne qui atteint la cible, le reste hors partie.
const d = (p, c, m, r) => ({ p, c, a: "", m, r });
const donnes = [d(0, 100, 1, true), d(1, 80, 2, false), d(1, "capot", 2, true), d(0, 90, 1, false)];
assert.deepEqual(json(Marque.totaux(donnes, engine.WIN_SCORE)), {
  scores: [420, 660],
  cumuls: [[100, 0], [420, 0], [420, 500], [420, 660]],
  gagnant: -1,
});
assert.deepEqual(json(Marque.totaux(donnes.slice(0, -1), 1010).scores), [420, 500], "dernière donne annulée");
assert.deepEqual(json(Marque.totaux(donnes, 500)), { scores: [420, 500], cumuls: [[100, 0], [420, 0], [420, 500]], gagnant: 1 });
assert.equal(Marque.totaux([d(0, "generaleb", 4, true)], 1010).gagnant, 0);
assert.equal(Marque.totaux([d(0, 160, 4, true), d(0, 160, 2, true), d(0, 80, 1, true)], 1041).gagnant, -1);
assert.deepEqual(json(Marque.totaux([], 1010)), { scores: [0, 0], cumuls: [], gagnant: -1 });

// Donneur : tourne à chaque donne, dans les deux sens.
const etat = { ...json(Marque.nouvelle()), premier: 3, donnes };
assert.equal(Marque.donneur({ ...etat, donnes: [] }), 3);
assert.equal(Marque.donneur({ ...etat, donnes: donnes.slice(0, 1) }), 0);
assert.equal(Marque.donneur({ ...etat, premier: 0, sens: -1, donnes: donnes.slice(0, 1) }), 3);

// Mémoire du navigateur : relue telle quelle, ou nettoyée si elle est abîmée.
const bon = { noms: ["Les Rois", ""], cible: 2000, premier: 2, sens: -1, donnes };
assert.deepEqual(json(Marque.lire(JSON.stringify(bon))), bon);
for (const abime of [null, undefined, "", "{", "null", "3", '"x"', "[]", '{"noms":3,"cible":"1010","donnes":{}}'])
  assert.deepEqual(json(Marque.lire(abime)), json(Marque.nouvelle()), `mémoire ${abime}`);
const faux = [null, 4, {}, d(2, 100, 1, true), d(0, 85, 1, true), d(0, 170, 1, true), d(0, "toString", 1, true), d(0, 100, 3, true), d(0, 100, 1, "oui"), { ...d(0, 100, 1, true), a: "<b>" }];
assert.deepEqual(json(Marque.lire(JSON.stringify({ ...bon, donnes: [...faux, donnes[0]] })).donnes), [donnes[0]]);

console.log(`marque.test.js : ${cas} donnes comparées au moteur, totaux et mémoire OK`);
