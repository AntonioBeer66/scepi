// Page « Apprendre la coinche » : chaque réponse d'ecole.json est retrouvée par un
// autre chemin que le générateur (cartes essayées une à une dans le moteur, barème
// lu dans REGLES_COINCHE.md, contratReussi), puis les pages FR et EN sont relues.
//   node tests/ecole.test.js
import assert from "node:assert/strict";
import fs from "node:fs";
import { actOn, contratReussi, teamOf } from "../src/coinche/engine.js";
import { QUOTAS, SORTIE, carte, generer, partie } from "../tools/ecole.mjs";

const lire = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const json = fs.readFileSync(SORTIE, "utf8").replace(/\r\n/g, "\n");
assert.equal(json, generer(), "ecole.json n'est plus à jour : node tools/ecole.mjs");
assert.ok(json.length < 60 * 1024, "ecole.json dépasse 60 Ko");
const banque = JSON.parse(json);
const toutes = Object.values(banque).flat();
assert.equal(new Set(toutes.map((q) => q.id)).size, toutes.length, "identifiants uniques");
for (const [exo, quotas] of Object.entries(QUOTAS))
  for (const [r, n] of Object.entries(quotas))
    assert.equal(banque[exo].filter((q) => q.r === r).length, n, `${exo} / ${r}`);

// Barème et ordre des cartes, lus dans la spécification (§6).
const RANGS = { Valet: "J", 9: "9", As: "A", 10: "10", Roi: "K", Dame: "Q", 8: "8", 7: "7" };
const bareme = { atout: {}, hors: {} };
const force = { atout: {}, hors: {} };
for (const [, n, a, pa, h, ph] of lire("REGLES_COINCHE.md").matchAll(/^\| (\d) \| (\w+) \| (\d+) \| (\w+) \| (\d+) \|\r?$/gm)) {
  bareme.atout[RANGS[a]] = +pa;
  bareme.hors[RANGS[h]] = +ph;
  force.atout[RANGS[a]] = 9 - n;
  force.hors[RANGS[h]] = 9 - n;
}
assert.equal(Object.keys(bareme.atout).length + Object.keys(bareme.hors).length, 16, "barème lu en entier");
const points = (c, atout) => bareme[c.suit === atout ? "atout" : "hors"][c.rank];
const cartes = (s) => s.split(" ").map(carte);
const rang = (c, atout, demandee) => (c.suit === atout ? 100 + force.atout[c.rank] : c.suit === demandee ? force.hors[c.rank] : -1);
const gagnant = (pli, atout) => {
  const v = pli.map((c) => rang(c, atout, pli[0].suit));
  return v.indexOf(Math.max(...v));
};

for (const q of banque.carte) {
  const main = cartes(q.m);
  const pli = cartes(q.p);
  assert.equal(new Set([...main, ...pli]).size, main.length + pli.length, `${q.id} : carte en double`);
  const permises = main.filter((c) => {
    const g = partie({
      atout: q.a, mains: [main, [], [], []], plisJoues: 0,
      pliCourant: pli.map((x, i) => ({ siege: 4 - pli.length + i, carte: x })),
    });
    return actOn(g, 0, { type: "JOUER", carte: c }) === undefined;
  });
  assert.deepEqual(q.o.split(" "), permises.map((c) => c.id), q.id);
  assert.equal(q.g, gagnant(pli, q.a), `${q.id} : maître`);
  const demandee = pli[0].suit;
  const maitre = pli[q.g];
  const partenaire = 4 - pli.length + q.g === 2;
  const bat = main.some((c) => c.suit === q.a && rang(c, q.a) > rang(maitre, q.a, demandee));
  const fournit = main.some((c) => c.suit === demandee);
  const coupe = main.some((c) => c.suit === q.a);
  const attendue = fournit
    ? demandee !== q.a ? "fournir" : !bat ? "sous-fournir" : partenaire ? "monter-partenaire" : "monter"
    : partenaire ? "partenaire" : !coupe ? "defausse" : maitre.suit !== q.a ? "couper" : bat ? "surcouper" : "sous-couper";
  assert.equal(q.r, attendue, q.id);
}

// Pli rejoué carte par carte dans le moteur : gagnant et points.
function rejouer(q, entame, dernier) {
  const pli = cartes(q.p);
  const mains = [[], [], [], []];
  pli.forEach((c, i) => mains[(entame + i) % 4].push(c));
  const g = partie({ atout: q.a, mains, entame, plisJoues: dernier ? 7 : 0, pointsPlis: [0, 0], plisGagnes: [0, 0] });
  pli.forEach((c, i) => assert.equal(actOn(g, (entame + i) % 4, { type: "JOUER", carte: c }), undefined, q.id));
  return g.lastTrick;
}

for (const q of banque.pli) {
  const pli = cartes(q.p);
  assert.equal((q.e + q.g) % 4, rejouer(q, q.e).winnerSeat, q.id);
  assert.equal(q.g, gagnant(pli, q.a), q.id);
  const atouts = pli.filter((c) => c.suit === q.a).length;
  const leurre = pli.some((c) => c.suit !== pli[0].suit && force.hors[c.rank] > force.hors[pli[q.g].rank]);
  assert.equal(q.r, pli[0].suit === q.a ? "atout-demande" : atouts > 1 ? "surcoupe" : atouts ? "coupe" : leurre ? "defausse" : "couleur", q.id);
}

for (const q of banque.points) {
  const pli = cartes(q.p);
  assert.deepEqual(q.v, pli.map((c) => points(c, q.a)), `${q.id} : valeur des cartes`);
  assert.equal(q.c[0], q.v.reduce((a, b) => a + b, q.d ? 10 : 0), q.id);
  assert.equal(q.c[0], rejouer(q, 0, q.d).points, `${q.id} : moteur`);
  const forts = pli.filter((c) => c.rank === "J" || c.rank === "9");
  assert.equal(q.r, q.d ? "dernier" : forts.some((c) => c.suit === q.a) ? "valet-neuf" : forts.length ? "faux-atout" : "simple", q.id);
}

for (const q of banque.score) {
  const capot = q.n === 250;
  const contrat = { type: capot ? "CAPOT" : "NUMERIQUE", montant: q.n, equipePreneur: teamOf(0), preneur: 0 };
  const reussi = (b) => contratReussi(contrat, [q.t, 162 - q.t], capot ? [q.t, 8 - q.t] : [5, 3], !!b);
  const ok = reussi(q.b);
  assert.equal(q.c[0], ok ? q.n * q.k : -160 * q.k, q.id);
  const attendue = capot
    ? ok ? "capot" : "capot-chute"
    : ok ? (reussi(0) ? "reussi" : "belote-sauve")
    : q.b ? (q.t < 81 ? "belote-perdue" : "belote-insuffisante")
    : q.n === 80 && q.t >= 80 ? "quatre-vingts" : "chute";
  assert.equal(q.r, attendue, q.id);
}
for (const q of [...banque.points, ...banque.score])
  assert.equal(new Set(q.c).size, 4, `${q.id} : quatre choix différents`);

// Une phrase par code de raison, une page par langue, et la FAQ des moteurs de
// recherche mot pour mot celle de la page.
const script = lire("site/assets/js/ecole.js");
const phrases = script.slice(script.indexOf("const RAISON"), script.indexOf("const FOIS"));
for (const quotas of Object.values(QUOTAS))
  for (const r of Object.keys(quotas)) assert.ok(new RegExp(`^ {6}"?${r}"?: `, "m").test(phrases), `phrase absente : ${r}`);
const nu = (h) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
for (const racine of ["site", "site/en"]) {
  const page = lire(`${racine}/jeux/coinche/apprendre/index.html`);
  const graphe = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])["@graph"];
  const faq = graphe.find((x) => x["@type"] === "FAQPage").mainEntity.map((q) => [q.name, q.acceptedAnswer.text]);
  const visible = [...page.matchAll(/<h3>(.*?)<\/h3>\s*<p>(.*?)<\/p>/gs)].map(([, q, a]) => [nu(q), nu(a)]);
  assert.deepEqual(faq, visible, `${racine} : FAQ`);
  assert.equal(graphe.find((x) => x["@type"] === "BreadcrumbList").itemListElement.length, 4);
  // Le tableau de la page suit le barème : atout, puis hors atout.
  const lignes = [...page.matchAll(/<tr(?: class="est-nul")?><th scope="row"[^>]*>[^<]+<\/th><td class="ec-nombre">(\d+)<\/td>/g)].map((m) => +m[1]);
  assert.deepEqual(lignes.slice(0, 16), [20, 14, 11, 10, 4, 3, 0, 0, 11, 10, 4, 3, 2, 0, 0, 0], `${racine} : barème`);
  assert.ok(!/github|\.md\b/i.test(page), `${racine} : pas de lien GitHub ni .md`);
}

console.log(`ecole.test.js : ${toutes.length} questions vérifiées par le moteur, pages FR et EN OK`);
