// Duel de deux moteurs sur le seul jeu de la carte : le moteur B fait les
// enchères (mêmes contrats aux deux tables), puis la donne est jouée deux
// fois, camps échangés. Bien moins de bruit que coinche-ab.js pour juger un
// changement qui ne touche pas les enchères ; donnes indépendantes, à 0-0.
//   node tests/coinche-duel-cartes.js <A.js> <B.js> [secondes, défaut 300] [mondes] [première donne]
import { fork } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import { seatView } from '../src/coinche/host.js';
import { rng } from './coinche-sim.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

// Fait avancer la donne jusqu'à `fin` ; qui(siège) rend le moteur qui décide.
function avance(arbitre, G, qui, fin) {
  for (let i = 0; i < 80 && !fin(G); i++) {
    if (G.phase === 'SURCOINCHE') {
      const s = [0, 1, 2, 3].find((x) => x % 2 === G.contract.equipePreneur && qui(x).bots.wantsToSurcoinche(seatView(G, x), x));
      arbitre.actOn(G, s ?? null, s === undefined ? { type: 'TIMEOUT', tour: G.tour } : { type: 'SURCOINCHER' });
      continue;
    }
    const s = G.joueurActif;
    const v = seatView(G, s);
    const a = qui(s).bots.turnAction(v, s);
    const err = arbitre.actOn(G, s, { ...a, memo: { bidMemo: v.bidMemo[s], forced: v.forced } });
    if (err) throw new Error(`${err} ${JSON.stringify(a)}`);
    if (G.phase === 'ENCHERES' && G.contract && !G.contract.coinche && a.type === 'ENCHERIR') {
      const d = [0, 1, 2, 3].find((x) => x % 2 !== G.contract.equipePreneur && qui(x).bots.wantsToCoinche(seatView(G, x), x));
      if (d !== undefined) arbitre.actOn(G, d, { type: 'COINCHER' });
    }
  }
}

function donne(A, B, k) {
  const r = rng(777000 + k);
  const G = B.createGame([0, 1, 2, 3].map(() => ({ type: 'bot', name: 'x' })), r);
  const n0 = G.donneNumero;
  avance(B, G, () => B, (g) => g.phase === 'JEU' || g.donneNumero !== n0);
  if (G.donneNumero !== n0) return null;
  const pts = [0, 1].map((eqA) => {
    const g = clone(G);
    avance(B, g, (s) => (s % 2 === eqA ? A : B), (x) => x.phase !== 'JEU');
    const b = 1 - eqA;
    return g.scores[b] - g.scores[1 - b];
  });
  return (pts[0] + pts[1]) / 2; // B − A
}

if (process.argv[2] === '--w') {
  const [, , , a, b, mc] = process.argv;
  const [A, B] = await Promise.all([a, b].map((f) => import(pathToFileURL(f).href)));
  if (mc) A.tuning.mcSamples = B.tuning.mcSamples = +mc;
  process.on('message', (k) => (k === null ? process.exit(0) : process.send({ x: donne(A, B, k) })));
  process.send({});
} else {
  const [a, b, sec = '300', mc = '', prem = '0'] = process.argv.slice(2);
  const tag = `.coinche-ab-${Date.now()}`;
  const snap = (f, t) => { const p = path.join(path.dirname(path.resolve(f)), `${tag}-${t}.js`); fs.copyFileSync(f, p); return p; };
  const files = [snap(a, 'A'), snap(b, 'B')];
  const t0 = Date.now();
  let k = +prem, n = 0, s = 0, s2 = 0, diff = 0;
  let left = os.availableParallelism() - 1;
  for (let w = left; w > 0; w--) {
    const c = fork(import.meta.filename, ['--w', ...files, mc]);
    c.on('message', ({ x }) => {
      if (typeof x === 'number') { n++; s += x; s2 += x * x; if (x) diff++; }
      c.send(Date.now() - t0 < sec * 1000 ? k++ : null);
    });
    c.on('exit', () => {
      if (--left) return;
      for (const f of files) fs.unlinkSync(f);
      const m = s / n;
      console.log(`B − A : ${m >= 0 ? '+' : ''}${m.toFixed(2)} pts/donne ± ${(2 * Math.sqrt((s2 / n - m * m) / n)).toFixed(2)} (2σ), ${n} donnes de ${prem} à ${k - 1}, ${(100 * diff / n).toFixed(0)} % de résultats différents, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    });
  }
}
