// Outils de l'écran de coinche : raison d'une carte refusée (d'accord avec
// computeLegal sur des milliers de positions tirées au hasard), codes de
// table, chiffres du joueur, bilan d'une partie, partage.
//   node tests/coinche-client.test.js
import assert from "assert";
import { computeLegal, raisonInterdite } from "../src/coinche/engine.js";
import { CODE_MIN, MAX_NAME, normCode } from "../src/online/tables.js";
import {
  bilan,
  codeAuHasard,
  compterStats,
  garderPseudo,
  lirePseudo,
  lireStats,
  partager,
  statsApres,
  statsDepuis,
} from "../src/coinche/client/outils.js";

// ---- raisonInterdite ---------------------------------------------------------

const card = (id) => ({ id, rank: id.slice(0, -1), suit: id.slice(-1) });
const pli = (...ids) => ids.map((id, i) => ({ siege: (i + 1) % 4, carte: card(id) })); // siège 0 joue après
const raison = (atout, main, plays, id) => raisonInterdite(main.map(card), pli(...plays), atout, 0, card(id));

assert.equal(raison("S", ["7H", "AC"], ["KH"], "AC"), "fournir");
assert.equal(raison("H", ["7H", "JH", "AC"], ["9H"], "7H"), "monter");
assert.equal(raison("H", ["7H", "AC"], ["9H"], "AC"), "fournir");
assert.equal(raison("S", ["7S", "AC"], ["KH"], "AC"), "couper");
assert.equal(raison("S", ["JS", "7S", "AC"], ["KH", "8C", "9S"], "7S"), "surcouper");
assert.equal(raison("S", ["JS", "7S", "AC"], ["KH", "8C", "9S"], "AC"), "surcouper");
assert.equal(raison("S", ["7S", "AC"], ["KH", "8C", "9S"], "AC"), "couper", "pas plus fort : couper quand même");
assert.equal(raison("S", ["7S", "AC"], ["7H", "AH", "8H"], "AC"), null, "partenaire maître");
assert.equal(raison("TA", ["7H", "JH"], ["9H"], "7H"), "monter");
assert.equal(raison("SA", ["7H", "AH", "AC"], ["KH"], "7H"), null, "sans atout : pas d'obligation de monter");
assert.equal(raison("SA", ["7H", "AC"], ["KH"], "AC"), "fournir");
assert.equal(raison("TA", ["7S", "AC"], ["KH"], "AC"), null, "tout atout : pas de coupe");

const DECK = ["7", "8", "9", "10", "J", "Q", "K", "A"].flatMap((r) => ["H", "D", "C", "S"].map((s) => r + s));
const ATOUTS = ["H", "D", "C", "S", "TA", "SA"];
let graine = 7;
const alea = (n) => (graine = (graine * 48271) % 2147483647) % n;
const vues = {};
for (let k = 0; k < 20000; k++) {
  const d = DECK.slice();
  for (let i = 31; i > 0; i--) {
    const j = alea(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  const atout = ATOUTS[k % 6];
  const siege = alea(4);
  const n = alea(4);
  const poses = d.splice(0, n).map((id, i) => ({ siege: (siege - n + i + 4) % 4, carte: card(id) }));
  const main = d.slice(0, 1 + alea(8)).map(card);
  const legales = new Set(computeLegal(main, poses, atout, siege).map((c) => c.id));
  for (const c of main) {
    const r = raisonInterdite(main, poses, atout, siege, c);
    assert.equal(r === null, legales.has(c.id), `${c.id} : ${r}`);
    if (!r) continue;
    vues[r] = (vues[r] || 0) + 1;
    // La raison donnée est vraie de cette main et de ce pli.
    const demandee = poses[0].carte.suit;
    const aLaCouleur = main.some((x) => x.suit === demandee);
    assert.equal(aLaCouleur, r === "fournir" || r === "monter", r);
    if (r === "monter") assert.ok(c.suit === demandee && (atout === demandee || atout === "TA"));
    if (r === "couper" || r === "surcouper") assert.ok(main.some((x) => x.suit === atout));
    if (r === "surcouper") assert.ok(poses.some((e) => e.carte.suit === atout));
  }
}
assert.deepEqual(Object.keys(vues).sort(), ["couper", "fournir", "monter", "surcouper"]);

// ---- Codes de table --------------------------------------------------------------

for (let i = 0; i < 2000; i++) {
  const c = codeAuHasard();
  assert.match(c, /^[A-HJ-NP-Z2-9]{5}$/);
  assert.equal(normCode(c), c, "code inchangé par le serveur");
  assert.ok(c.length >= CODE_MIN);
}
assert.equal(codeAuHasard(new Uint8Array([0, 31, 32, 255, 24])), "A9A92");

// ---- Pseudo et chiffres gardés ------------------------------------------------

assert.equal(lirePseudo(), "", "sans stockage : rien, sans erreur");
garderPseudo("Zoé");
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
garderPseudo("  Zoé\n de Cergy-Pontoise la grande ");
assert.ok([...lirePseudo()].length <= MAX_NAME && lirePseudo().startsWith("Zoé de Cergy"));
store.set("scepi-coinche-pseudo", "x".repeat(500));
assert.equal(lirePseudo().length, MAX_NAME, "longueur bornée à la lecture aussi");

const zero = { v: 1, parties: 0, victoires: 0, serie: 0, donnes: 0, prises: 0, reussies: 0 };
const bon = { v: 1, parties: 4, victoires: 3, serie: 2, donnes: 30, prises: 9, reussies: 6 };
assert.deepEqual(statsDepuis(JSON.stringify({ ...bon, autre: "<b>" })), bon, "champs inconnus écartés");
for (const mauvais of [
  null, "", "{", "[]", "3", "null",
  { ...bon, v: 2 }, { ...bon, parties: -1 }, { ...bon, donnes: "30" }, { ...bon, donnes: 1.5 },
  { ...bon, victoires: 5 }, { ...bon, serie: 4 }, { ...bon, reussies: 10 }, { ...bon, prises: 31 },
])
  assert.deepEqual(statsDepuis(typeof mauvais === "object" && mauvais ? JSON.stringify(mauvais) : mauvais), zero);

const donne = (preneur, reussi, gain = 200) => ({ preneur, reussi, gain });
const jeu = { phase: "JEU", scores: [0, 0], history: [] };
const score = { phase: "SCORE", scores: [200, 0], history: [donne(2, true)] };
const fin = { phase: "TERMINEE", scores: [1200, 300], history: score.history };
assert.equal(statsApres(zero, score, null, 2), null, "page rechargée sur un résultat : déjà compté");
assert.equal(statsApres(zero, score, jeu, -1), null, "spectateur");
assert.equal(statsApres(zero, score, score, 2), null, "même état reçu deux fois");
assert.equal(statsApres(zero, jeu, fin, 2), null, "partie relancée : l'historique repart de zéro");
assert.deepEqual(statsApres(zero, score, jeu, 2), { ...zero, donnes: 1, prises: 1, reussies: 1 });
assert.deepEqual(statsApres(zero, score, jeu, 0), { ...zero, donnes: 1 }, "prise du partenaire");
assert.deepEqual(statsApres(bon, fin, score, 0), { ...bon, parties: 5, victoires: 4, serie: 3 });
assert.deepEqual(statsApres(bon, fin, score, 1), { ...bon, parties: 5, serie: 0 }, "défaite : la série s'arrête");
compterStats(score, jeu, 2);
compterStats(fin, score, 2);
assert.deepEqual(lireStats(), { v: 1, parties: 1, victoires: 1, serie: 1, donnes: 1, prises: 1, reussies: 1 });

// ---- Bilan de fin de partie --------------------------------------------------------

const h = [donne(0, true, 260), donne(2, false, 320), donne(1, false, 160), donne(3, true, 500)];
assert.deepEqual(bilan(h, 0), { donnes: 4, prises: 2, reussies: 1, gain: 260 });
assert.deepEqual(bilan(h, 1), { donnes: 4, prises: 2, reussies: 1, gain: 500 });
assert.deepEqual(bilan([], 0), { donnes: 0, prises: 0, reussies: 0, gain: 0 });

// ---- Partage --------------------------------------------------------------------------

const set = (nav) => Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });
const quoi = { title: "T", text: "Viens :", url: "https://x/?code=A" };
const refus = (name) => ({ share: async () => { throw Object.assign(new Error(), { name }); } });
let copie = null;
const clipboard = { writeText: async (s) => { copie = s; } };
set({ share: async () => {} });
assert.equal(await partager(quoi), "partage");
set({ ...refus("AbortError"), clipboard });
assert.equal(await partager(quoi), "annule");
assert.equal(copie, null, "partage annulé : rien n'est copié");
set({ ...refus("NotAllowedError"), clipboard });
assert.equal(await partager(quoi), "copie");
assert.equal(copie, "Viens : https://x/?code=A");
set({});
assert.equal(await partager(quoi), "lien", "ni partage ni presse-papiers");

console.log("Écran de coinche : raisons de refus, codes, pseudo, chiffres, bilan et partage corrects.");
