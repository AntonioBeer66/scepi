// Ce que les bots lisent de la table : rien qu'un joueur attentif ne verrait,
// et la lecture apprise des cartes et des enchères humaines va dans le bon sens.
import assert from 'assert';
import { actOn, bots, createGame, lecture, maskOf, tuning } from '../src/coinche/engine.js';
import { seatView } from '../src/coinche/host.js';
import { play, rng } from './coinche-sim.js';

let n = 0;
const ok = (c, m) => { n++; assert.ok(c, m); };
const card = (id) => ({ id, rank: id.slice(0, -1), suit: id.slice(-1) });
const cards = (s) => s.split(' ').filter(Boolean).map(card);

// 1. Manques, atouts restants, appels et refus se recalculent depuis les
// seules cartes tombées : aucune déduction ne vient d'une main cachée.
{
  const { mcSamples } = tuning;
  tuning.mcSamples = 0;
  let vus = 0;
  let signaux = 0;
  for (const type of ['bot', 'human']) for (let g = 0; g < 2; g++) {
    const decide = {
      ...bots,
      turnAction(v, s) {
        // La vue décrit l'état avant cette carte ; on la rejoue à blanc.
        if (v.phase === 'JEU' && v.plisJoues + v.pliCourant.length && v.contract.type === 'NUMERIQUE') {
          const g2 = { ...v, seats: v.seats.map(() => ({ type })) };
          const vrai = JSON.parse(JSON.stringify(g2));
          // Une carte de plus au journal : l'instantané qui la précède est l'état présent.
          vrai.playedBy[s].push(v.hands[s][0]);
          const p = lecture.cartesPosees(vrai).pop();
          ok(p.s === s, 'le tour se déduit des cartes');
          ok(JSON.stringify(p.g.void) === JSON.stringify(v.void), 'manques publics');
          ok(JSON.stringify(p.g.trumpMax) === JSON.stringify(v.trumpMax), 'atouts restants publics');
          if (type === 'bot') {
            ok(JSON.stringify([p.g.appel, p.g.refus]) === JSON.stringify([v.appel, v.refus]), 'signaux publics');
            signaux += v.appel.some((a) => Object.keys(a).length);
          }
          vus++;
        }
        return bots.turnAction(v, s);
      },
    };
    play({ createGame, actOn, bots, tuning }, { dealSeed: 40 + g, decide: () => decide });
  }
  tuning.mcSamples = mcSamples;
  ok(vus > 300 && signaux > 10, `assez de positions (${vus}, ${signaux} avec appel)`);
}

// 2. La vue d'un siège ne dit rien des forçages du partenaire.
{
  const G = createGame([0, 1, 2, 3].map(() => ({ type: 'bot' })), rng(3));
  G.bidMemo[2] = { forced: 1 };
  ok(!JSON.stringify(seatView(G, 0)).includes('forced'), 'forçage du partenaire caché');
}

const etat = (over) => ({
  phase: 'JEU', hands: [[], [], [], []], contract: { type: 'NUMERIQUE', montant: 100, atout: 'H', preneur: 0, equipePreneur: 0 },
  donneAnnonces: [], bidLog: [], bidMemo: [{}, {}, {}, {}], scores: [0, 0], donneur: 3, seen: {}, void: [{}, {}, {}, {}],
  trumpMax: [8, 8, 8, 8], appel: [{}, {}, {}, {}], refus: [{}, {}, {}, {}], pliCourant: [], plisJoues: 0, pointsPlis: [0, 0],
  plisGagnes: [0, 0], plisSiege: [0, 0, 0, 0], playedBy: [[], [], [], []], seats: [0, 1, 2, 3].map(() => ({ type: 'bot' })), belote: {}, ...over,
});

// 3. Belote muette : l'attaquant qui a posé le Roi d'atout sans annonce n'a pas la Dame.
{
  const pli = cards('KH 7H 8H 9H');
  const G = etat({
    hands: [[], cards('AS 10S 8D 7D 9C 8C 7C'), [], []], playedBy: pli.map((c) => [c]), plisJoues: 1,
    seen: Object.fromEntries(pli.map((c) => [c.id, true])),
  });
  const w = lecture.mcWorlds(G, 1, 200);
  ok(w.length === 200 && w.every((x) => !x[0].some((c) => c.id === 'QH')), 'pas de Dame chez le preneur');
  ok(w.some((x) => x[2].some((c) => c.id === 'QH')) && w.some((x) => x[3].some((c) => c.id === 'QH')), 'la Dame est ailleurs');
}

// 4. Relire les cartes : les mondes rendus comptent bien n au total, sont des
// partages valides, et un humain qui entame sans As en a moins souvent un.
{
  const G = etat({
    hands: [[], [], cards('KH 7H 8S 9S 7D 9D JC 8C'), []], pliCourant: [{ siege: 0, carte: card('8H') }, { siege: 1, carte: card('9H') }],
    playedBy: [cards('8H'), cards('9H'), [], []], seen: { '8H': true, '9H': true },
  });
  const w = lecture.mondesLus(G, 2, 96);
  ok(w.reduce((t, x) => t + x.n, 0) === 96, 'le compte des mondes est exact');
  ok(w.every((x) => maskOf([...x[0], ...x[1], ...x[3], ...G.hands[2], ...cards('8H 9H')]) === -1), 'chaque monde partage les 32 cartes');
  const E = etat({
    contract: { type: 'NUMERIQUE', montant: 100, atout: 'H', preneur: 1, equipePreneur: 1 },
    hands: [[], cards('JH 9H 8H 7H KS 9S QD JD'), [], []], pliCourant: [{ siege: 0, carte: card('7C') }], playedBy: [cards('7C'), [], [], []], seen: { '7C': true },
    seats: ['human', 'bot', 'bot', 'bot'].map((type) => ({ type })),
  });
  const as = (l) => l.reduce((t, x) => t + (x.n || 1) * x[0].some((c) => c.rank === 'A' && c.suit !== 'H'), 0) / l.reduce((t, x) => t + (x.n || 1), 0);
  ok(as(lecture.mondesLus(E, 1, 384)) < as(lecture.mcWorlds(E, 1, 384)) - 0.1, 'entame sans As d’un humain : moins d’As chez lui');
}

// 5. Enchères humaines : 100 à cœur dit le Valet et la longueur, sans exclure une main libre.
{
  const e = { seat: 0, type: 'human', montant: 100, atout: 'H', cur: null, passes: 0 };
  const lu = (h) => lecture.chanceHumain(lecture.optionsHumain({ e, partnerBid: null }, [e]), maskOf(cards(h)));
  ok(lu('JH 9H AH 7H AS 8S 7D 8C') > 5 * lu('QH 8H 7H KS QS 8D 7D 8C'), 'main forte bien plus probable');
  ok(lu('QH 8H 7H KS QS 8D 7D 8C') > 0, 'rien d’impossible chez un humain');
  const passe = { seat: 0, type: 'human', cur: null, passes: 0 };
  const o = lecture.optionsHumain({ e: passe, partnerBid: null }, [passe]);
  ok(lecture.chanceHumain(o, maskOf(cards('QH 8H 7H KS QS 8D 7D 8C'))) > 0.8, 'une main faible passe');
}
console.log(`Lecture de la table : ${n} vérifications passées.`);
