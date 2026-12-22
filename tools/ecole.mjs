// Questions de la page « Apprendre la coinche » (site/assets/js/ecole.json),
// tirées et corrigées par le vrai moteur : ecole.js n'a aucune règle à lui.
//   node tools/ecole.mjs
// Sièges vus du lecteur : 0 toi, 1 à droite, 2 ton partenaire, 3 à gauche.
//   carte  : a atout, m main, p pli en cours (tu es le suivant), o cartes permises, g rang du maître dans p, r raison
//   pli    : a atout, p pli, e siège qui entame, g rang du gagnant dans p, r raison
//   points : a atout, p pli, v points de chaque carte, d dernier pli, c choix (le premier est le bon), r raison
//   score  : a atout, n contrat, k multiplicateur, b belote, t points de plis (ou nombre de plis au capot),
//            c choix (le premier est le bon ; négatif : pour la défense), r raison
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import {
  PLAIN_FORCE, RANKS, SUITS, TRUMP_FORCE,
  actOn, bidType, computeLegal, contractValue, createGame, trickWinnerSeat,
} from "../src/coinche/engine.js";
import { rng, shuffle } from "../tests/coinche-sim.js";

export const SORTIE = fileURLToPath(new URL("../site/assets/js/ecole.json", import.meta.url));
export const PAQUET = SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank, id: rank + suit })));
export const carte = (id) => PAQUET.find((c) => c.id === id);

// Partie du moteur prête à jouer un pli, posée à la main.
export function partie({ atout, mains, entame = 0, montant = 100, multiplicateur = 1, ...reste }) {
  const g = createGame([0, 1, 2, 3].map((s) => ({ type: "human", name: `J${s}` })), rng(1));
  g.contract = {
    id: 1, type: bidType(montant), montant, atout, preneur: 0, equipePreneur: 0,
    coinche: multiplicateur > 1, surcoinche: multiplicateur > 2,
  };
  return Object.assign(g, {
    multiplicateur, phase: "JEU", pliCourant: [], joueurActif: entame,
    hands: mains.map((m) => m.slice()), ...reste,
  });
}

// Pli complet joué par le moteur ; renvoie la partie après le pli.
export function jouerPli(pli, options) {
  const mains = [[], [], [], []];
  for (const { siege, carte: c } of pli) mains[siege].push(c);
  const g = partie({ mains, entame: pli[0].siege, ...options });
  for (const { siege, carte: c } of pli) {
    const refus = actOn(g, siege, { type: "JOUER", carte: c }, rng(1));
    if (refus) throw new Error(`${c.id} : ${refus}`);
  }
  return g;
}

// Points d'une carte selon le moteur : seule carte qui compte dans son pli.
const valeurs = {};
function valeur(c, atout) {
  const cle = c.id + atout;
  if (!(cle in valeurs)) {
    const vides = PAQUET.filter((x) => x.suit !== c.suit && x.suit !== atout && (x.rank === "7" || x.rank === "8"));
    const pli = [c, ...vides.slice(0, 3)].map((x, siege) => ({ siege, carte: x }));
    valeurs[cle] = jouerPli(pli, { atout }).lastTrick.points;
  }
  return valeurs[cle];
}

const RANGEMENT = "HCDS"; // rouges et noires alternées dans la main
const ids = (cartes) => cartes.map((c) => c.id || c.carte.id).join(" ");
const tirer = (liste, r) => liste[Math.floor(r() * liste.length)];
const force = (c, atout) => (c.suit === atout ? 100 + TRUMP_FORCE[c.rank] : PLAIN_FORCE[c.rank]);

// Quatre mains de n cartes, puis `combien` cartes permises posées depuis `entame`.
function debutDePli(r, n, entame, combien) {
  const atout = tirer(SUITS, r);
  const paquet = shuffle(PAQUET, r);
  const mains = [0, 1, 2, 3].map((s) => paquet.slice(s * n, s * n + n));
  const pli = [];
  for (let i = 0; i < combien; i++) {
    const siege = (entame + i) % 4;
    pli.push({ siege, carte: tirer(computeLegal(mains[siege], pli, atout, siege), r) });
  }
  return { atout, mains, pli };
}

function questionCarte(r) {
  const n = 4 + Math.floor(r() * 5);
  const poses = 1 + Math.floor(r() * 3);
  const { atout, mains, pli } = debutDePli(r, n, 4 - poses, poses);
  const main = mains[0].sort((a, b) => RANGEMENT.indexOf(a.suit) - RANGEMENT.indexOf(b.suit) || force(b, atout) - force(a, atout));
  const permises = computeLegal(main, pli, atout, 0);
  const maitre = pli.find((e) => e.siege === trickWinnerSeat(pli, atout));
  const demandee = pli[0].carte.suit;
  const atouts = main.some((c) => c.suit === atout);
  const plusFort = permises.every((c) => force(c, atout) > force(maitre.carte, atout));
  let raison;
  if (main.some((c) => c.suit === demandee)) {
    if (demandee !== atout) raison = "fournir";
    else if (!plusFort) raison = "sous-fournir";
    else raison = maitre.siege === 2 ? "monter-partenaire" : "monter";
  } else if (maitre.siege === 2) raison = atouts ? "partenaire" : null; // sans atout, deux raisons à la fois
  else if (!atouts) raison = "defausse";
  else if (maitre.carte.suit !== atout) raison = "couper";
  else raison = plusFort ? "surcouper" : "sous-couper";
  // Tout est permis : une main courte suffit. Sinon il faut une carte interdite.
  const libre = raison === "partenaire" || raison === "defausse";
  if (libre ? n > 5 : permises.length === main.length) return null;
  return raison && { a: atout, m: ids(main), p: ids(pli), o: ids(permises), g: pli.indexOf(maitre), r: raison };
}

function questionPli(r) {
  const entame = Math.floor(r() * 4);
  const { atout, pli } = debutDePli(r, 5, entame, 4);
  const g = pli.findIndex((e) => e.siege === trickWinnerSeat(pli, atout));
  const coupes = pli.filter((e) => e.carte.suit === atout).length;
  const demandee = pli[0].carte.suit;
  let raison = "couleur";
  if (demandee === atout) raison = "atout-demande";
  else if (coupes) raison = coupes > 1 ? "surcoupe" : "coupe";
  else if (pli.some((e) => e.carte.suit !== demandee && force(e.carte) > force(pli[g].carte))) raison = "defausse";
  return { a: atout, p: ids(pli), e: entame, g, r: raison };
}

function questionPoints(r) {
  const { atout, pli } = debutDePli(r, 5, 0, 4);
  const dernier = r() < 0.25;
  const total = jouerPli(pli, { atout, plisJoues: dernier ? 7 : 2, pointsPlis: [0, 0], plisGagnes: [0, 0] }).lastTrick.points;
  const v = pli.map((e) => valeur(e.carte, atout));
  if (total < 12) return null;
  const fort = (e) => e.carte.rank === "J" || e.carte.rank === "9";
  let raison = "simple";
  if (dernier) raison = "dernier";
  else if (pli.some((e) => fort(e) && e.carte.suit === atout)) raison = "valet-neuf";
  else if (pli.some(fort)) raison = "faux-atout";
  // Mauvaises réponses : les erreurs qu'on fait vraiment (barème de l'autre
  // colonne, dix de der oublié ou ajouté), puis des voisins.
  const autre = SUITS.find((s) => pli.every((e) => e.carte.suit !== s)) || SUITS.find((s) => s !== atout);
  const somme = (f) => pli.reduce((t, e) => t + f(e.carte), dernier ? 10 : 0);
  const erreurs = [
    somme((c) => valeur(c, c.suit)), somme((c) => valeur(c, c.suit === autre ? atout : autre)),
    dernier ? total - 10 : total + 10, ...shuffle([total - 4, total + 4, total - 3, total + 3, total + 7, total - 7], r),
  ];
  const faux = [...new Set(erreurs)].filter((x) => x !== total && x > 0).slice(0, 3);
  return { a: atout, p: ids(pli), v, d: dernier ? 1 : 0, c: [total, ...faux], r: raison };
}

// Donne terminée par le moteur : la défense fait le dernier pli (12 points),
// sauf au capot réussi.
export function finDeDonne({ atout, n, k, b, t }) {
  const autres = SUITS.filter((s) => s !== atout);
  const capot = n === 250;
  const dernier = (capot && t === 8 ? ["A", "7", "8", "9"] : ["7", "8", "9", "J"]).map((rang, siege) => ({
    siege, carte: carte(rang + autres[0]),
  }));
  const gagnes = capot ? t : 4;
  const points = capot ? 140 : t;
  return jouerPli(dernier, {
    atout, montant: n, multiplicateur: k, plisJoues: 7,
    pointsPlis: capot && t === 8 ? [141, 0] : [points, 150 - points],
    plisGagnes: capot && t === 8 ? [7, 0] : [gagnes, 7 - gagnes],
    plisSiege: [0, 0, 0, 0],
    belote: { holder: b ? 0 : null, kingPlayed: !!b, queenPlayed: !!b, beloteDeclared: !!b, rebeloteDeclared: !!b },
  }).dernierResultat;
}

function questionScore(r) {
  const capot = r() < 0.15;
  const q = {
    a: tirer(SUITS, r),
    n: capot ? 250 : tirer([80, 80, 90, 100, 110, 120, 130], r),
    k: tirer([1, 1, 2, 2, 4], r),
    b: !capot && r() < 0.5 ? 1 : 0,
  };
  q.t = capot ? tirer([7, 8], r) : q.n - 25 + Math.floor(r() * 36);
  const fin = (b) => finDeDonne({ ...q, atout: q.a, b });
  const res = fin(q.b);
  let raison;
  if (capot) raison = res.reussi ? "capot" : "capot-chute";
  else if (res.reussi) raison = fin(0).reussi ? "reussi" : "belote-sauve";
  else if (q.b) raison = res.beloteBonus ? "belote-insuffisante" : "belote-perdue";
  else raison = q.n === 80 && q.t >= 80 ? "quatre-vingts" : "chute";
  // La belote perdue n'apprend quelque chose que si 20 points auraient suffi.
  if (raison === "belote-perdue" && q.t + 20 < q.n) return null;
  const [nous, eux] = res.gains;
  const bon = nous || -eux;
  const valeurContrat = contractValue({ type: bidType(q.n), montant: q.n });
  const erreurs = [
    bon > 0 ? -160 * q.k : valeurContrat * q.k, // l'issue contraire
    ...shuffle([
      bon > 0 ? valeurContrat * (q.k === 1 ? 2 : 1) : -160 * (q.k === 1 ? 2 : 1),
      bon > 0 ? (valeurContrat + 20) * q.k : -valeurContrat * q.k,
      capot ? -valeurContrat * q.k : bon > 0 ? valeurContrat + q.t : -(162 - q.t),
    ], r),
    q.k === 4 ? bon / 2 : bon * 2,
  ];
  q.c = [bon, ...[...new Set(erreurs)].filter((x) => x !== bon).slice(0, 3)];
  return { ...q, r: raison };
}

// Combien de questions par raison (60 par exercice).
export const QUOTAS = {
  carte: { fournir: 8, monter: 8, "monter-partenaire": 6, "sous-fournir": 6, couper: 8, surcouper: 7, "sous-couper": 6, partenaire: 6, defausse: 5 },
  pli: { couleur: 12, defausse: 12, coupe: 12, surcoupe: 12, "atout-demande": 12 },
  points: { simple: 12, "valet-neuf": 20, "faux-atout": 14, dernier: 14 },
  score: { reussi: 11, chute: 10, "belote-sauve": 10, "belote-perdue": 6, "belote-insuffisante": 7, "quatre-vingts": 4, capot: 6, "capot-chute": 6 },
};
const TIRAGES = { carte: questionCarte, pli: questionPli, points: questionPoints, score: questionScore };

export function generer() {
  const tout = {};
  let graine = 20261222;
  for (const [exo, quotas] of Object.entries(QUOTAS)) {
    const r = rng(graine++);
    const vus = new Set();
    const reste = { ...quotas };
    tout[exo] = [];
    for (let essai = 0; Object.values(reste).some((n) => n > 0); essai++) {
      if (essai > 200000) throw new Error(`${exo} : quotas impossibles ${JSON.stringify(reste)}`);
      const q = TIRAGES[exo](r);
      if (!q || !(reste[q.r] > 0)) continue;
      const cle = JSON.stringify(q);
      if (vus.has(cle)) continue;
      vus.add(cle);
      reste[q.r]--;
      tout[exo].push({ id: `${exo}-${tout[exo].length + 1}`, ...q });
    }
  }
  // Une question par ligne : les différences se lisent dans git.
  const blocs = Object.entries(tout).map(([exo, qs]) => `"${exo}":[\n${qs.map((q) => JSON.stringify(q)).join(",\n")}\n]`);
  return `{${blocs.join(",\n")}}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const json = generer();
  fs.writeFileSync(SORTIE, json);
  console.log(`ecole.json : ${Object.values(JSON.parse(json)).flat().length} questions, ${(json.length / 1024).toFixed(1)} Ko`);
}
