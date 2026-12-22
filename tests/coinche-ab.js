// Duel A/B en « duplicate » entre deux versions de l'IA : le moteur de la
// version B arbitre la partie, les sièges d'une équipe délèguent leurs
// décisions (enchère, carte, coinche, surcoinche) au moteur A. Chaque donne
// est jouée deux fois, équipes échangées : la chance des cartes s'annule ;
// le hasard des bots repart de la même graine à chaque donne (reseed) : deux
// moteurs identiques font exactement 0.
//   node tests/coinche-ab.js <A/engine.js> <B/engine.js> [parties par cœur] [mondes MC, défaut 48] [première donne, défaut 0]
// REGLES=essec : duel au salon des règles de l'ESSEC.
// Tous les cœurs travaillent sur une file de parties ; un point d'étape
// s'affiche toutes les 30 s. Les fichiers sont copiés au lancement : on peut
// modifier le jeu pendant un duel.
import { fork } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { play } from './coinche-sim.js';

const WORKERS = os.availableParallelism?.() ?? os.cpus().length;

async function load(file, mc) {
  const engine = await import(pathToFileURL(file).href);
  if (mc !== undefined) engine.tuning.mcSamples = mc;
  engine.tuning.now = () => 0;
  return engine;
}

// Erreur-type par donne de départ : les donnes d'une même partie ne sont pas
// indépendantes. Estimateur de ratio sur les grappes (une grappe = une donne
// de départ et ses deux parties jumelles) : cl grappes ; css, cnn, csn :
// sommes de s², n², s·n, où s et n sont l'écart total et le nombre de paires
// de la grappe.
const empty = () => ({ games: 0, winsB: 0, pairs: 0, diff: 0, diff2: 0, cl: 0, css: 0, cnn: 0, csn: 0, stats: { A: {}, B: {} } });

// Une donne de départ g, jouée deux fois (A en équipe 0 puis en équipe 1).
function duel(A, B, g) {
  const res = empty();
  const bump = (v, k, x = 1) => { res.stats[v][k] = (res.stats[v][k] || 0) + x; };
  const runs = [];
  for (const teamA of [0, 1]) {
    const byDonne = new Map();
    const G = play(B, {
      dealSeed: 1000 + g, botSeed: 5000 + g, reseed: true, regles: process.env.REGLES || undefined,
      decide: (seat) => (seat % 2 === teamA ? A.bots : B.bots),
      on: {
        score(G) {
          const c = G.contract;
          const r = G.dernierResultat;
          const gain = [0, 0];
          gain[r.reussi ? c.equipePreneur : 1 - c.equipePreneur] = r.gain;
          byDonne.set(G.donneNumero - 1, gain[1 - teamA] - gain[teamA]); // B − A
          const v = c.equipePreneur === teamA ? 'A' : 'B';
          bump(v, 'contrats'); bump(v, 'montant', c.montant);
          if (r.reussi) bump(v, 'reussis');
          if (c.coinche) { const d = v === 'A' ? 'B' : 'A'; bump(d, 'coinches'); if (!r.reussi) bump(d, 'coinchesGagnees'); }
        },
      },
    });
    res.games++;
    const w = G.scores[0] > G.scores[1] ? 0 : 1;
    if (w !== teamA) res.winsB++;
    runs.push(byDonne);
  }
  let s = 0, n = 0;
  // Une donne passée par les quatre à une table et jouée à l'autre vaut 0 à
  // la première : la jeter fausserait les règles d'ouverture.
  const fin = Math.min(...runs.map((r) => Math.max(...r.keys())));
  for (const k of new Set([...runs[0].keys(), ...runs[1].keys()])) {
    if (k > fin) continue;
    const x = ((runs[0].get(k) ?? 0) + (runs[1].get(k) ?? 0)) / 2;
    res.pairs++; res.diff += x; res.diff2 += x * x;
    s += x; n++;
  }
  Object.assign(res, { cl: 1, css: s * s, cnn: n * n, csn: s * n });
  return res;
}

function merge(x, y) {
  for (const k of ['games', 'winsB', 'pairs', 'diff', 'diff2', 'cl', 'css', 'cnn', 'csn']) x[k] += y[k];
  for (const v of ['A', 'B']) for (const [k, n] of Object.entries(y.stats[v])) x.stats[v][k] = (x.stats[v][k] || 0) + n;
  return x;
}

function summary(r) {
  const mean = r.diff / r.pairs;
  const sd = Math.sqrt(Math.max(0, r.diff2 / r.pairs - mean * mean));
  const e2 = r.css - 2 * mean * r.csn + mean * mean * r.cnn; // Σ (s − mean·n)²
  const se = r.cl > 1 ? Math.sqrt((r.cl / (r.cl - 1)) * Math.max(0, e2)) / r.pairs : Infinity;
  return `B − A : ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} pts/donne ± ${(2 * se).toFixed(2)} (2σ par partie, ${r.cl} donnes de départ ; ± ${(2 * sd / Math.sqrt(r.pairs)).toFixed(2)} si les donnes étaient indépendantes ; ${r.pairs} paires)`;
}

if (process.argv[2] === '--worker') {
  const [, , , a, b, mc] = process.argv;
  const A = await load(a, mc === '' ? undefined : +mc);
  const B = await load(b, mc === '' ? undefined : +mc);
  process.on('message', (g) => (g === null ? process.exit(0) : process.send(duel(A, B, g))));
  process.send(null); // prêt
} else {
  const [a, b, per = '20', mc = '', first = '0'] = process.argv.slice(2);
  const stamp = Date.now();
  // Copie à côté du moteur : ses imports relatifs (client/i18n.js) y résolvent.
  const snap = (f, tag) => { const p = path.join(path.dirname(path.resolve(f)), `.coinche-ab-${stamp}-${tag}.js`); fs.copyFileSync(f, p); return p; };
  const fa = snap(a, 'A');
  const fb = snap(b, 'B');
  const t0 = Date.now();
  const total = +first + WORKERS * +per;
  const r = empty();
  let next = +first;
  let running = WORKERS;
  const tick = setInterval(() => r.pairs && console.error(`… ${r.games}/${2 * (total - first)} parties, ${((Date.now() - t0) / 1000).toFixed(0)} s, ${summary(r)}`), 30000);
  const done = () => {
    clearInterval(tick);
    const p = r.winsB / r.games;
    const s = (v) => {
      const t = r.stats[v];
      return `${t.contrats} contrats (moy. ${(t.montant / t.contrats).toFixed(0)}), ${(100 * t.reussis / t.contrats).toFixed(0)} % réussis, ${t.coinches || 0} coinches dont ${t.coinchesGagnees || 0} gagnées`;
    };
    console.log(`${r.games} parties (${r.games / 2} donnes jumelles de départ), ${((Date.now() - t0) / 1000).toFixed(0)} s, MC = ${mc || 'défaut'}`);
    console.log(summary(r));
    console.log(`Parties gagnées par B : ${(100 * p).toFixed(1)} % ± ${(200 * Math.sqrt(p * (1 - p) / r.games)).toFixed(1)}`);
    console.log(`A : ${s('A')}`);
    console.log(`B : ${s('B')}`);
    fs.unlinkSync(fa); fs.unlinkSync(fb);
  };
  for (let w = 0; w < WORKERS; w++) {
    const child = fork(import.meta.filename, ['--worker', fa, fb, mc], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    child.on('message', (res) => {
      if (res) merge(r, res);
      child.send(next < total ? next++ : null);
    });
    child.on('exit', (code) => {
      if (code) { console.error(`processus en échec (${code})`); process.exit(1); }
      if (--running === 0) done();
    });
  }
}
