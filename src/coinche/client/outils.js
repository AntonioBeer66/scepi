// Petits outils du salon et de la partie : code de table au hasard, partage,
// pseudo retenu, chiffres du joueur. Sans import du moteur : le salon
// (lobby.js) reste léger, la partie n'est chargée qu'au lancement.
import { cleanName } from "../../online/tables.js";

const PSEUDO_KEY = "scepi-coinche-pseudo";
const STATS_KEY = "scepi-coinche-stats";

// Stockage du navigateur ; indisponible (navigation privée) : on s'en passe.
function lire(cle) {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
}
function ecrire(cle, valeur) {
  try {
    if (valeur == null) localStorage.removeItem(cle);
    else localStorage.setItem(cle, valeur);
  } catch {
    // stockage indisponible ou plein
  }
}

export const lirePseudo = () => cleanName(lire(PSEUDO_KEY));
export const garderPseudo = (nom) => ecrire(PSEUDO_KEY, cleanName(nom));

// 32 signes (ni I ni O, ni 0 ni 1, pris l'un pour l'autre) : un octet modulo 32
// les tire tous avec la même chance.
const SIGNES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const codeAuHasard = (octets = crypto.getRandomValues(new Uint8Array(5))) =>
  [...octets].map((o) => SIGNES[o % 32]).join("");

// Feuille de partage du téléphone, sinon presse-papiers. Rend "partage",
// "annule", "copie", ou "lien" : rien n'a marché, à l'appelant de montrer le lien.
export async function partager({ title, text, url }) {
  if (navigator.share)
    try {
      await navigator.share({ title, text, url });
      return "partage";
    } catch (e) {
      if (e?.name === "AbortError") return "annule";
    }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return "copie";
  } catch {
    return "lien";
  }
}

// ---- Chiffres du joueur, gardés sur cet appareil --------------------------

const CHAMPS = ["parties", "victoires", "serie", "donnes", "prises", "reussies"];
const VIDE = { v: 1, parties: 0, victoires: 0, serie: 0, donnes: 0, prises: 0, reussies: 0 };

// Texte du stockage → chiffres ; tout ce qui est abîmé ou incohérent repart de zéro.
export function statsDepuis(texte) {
  try {
    const s = JSON.parse(texte);
    if (
      s?.v === 1 &&
      CHAMPS.every((k) => Number.isSafeInteger(s[k]) && s[k] >= 0) &&
      s.serie <= s.victoires &&
      s.victoires <= s.parties &&
      s.reussies <= s.prises &&
      s.prises <= s.donnes
    )
      return CHAMPS.reduce((o, k) => ({ ...o, [k]: s[k] }), { v: 1 });
  } catch {
    // JSON illisible
  }
  return { ...VIDE };
}

// Chiffres après le passage de l'état prev à G, ou null si rien n'a fini.
// prev absent (premier état reçu, page rechargée) : déjà compté, ou pas joué.
// Donnes prises dans l'historique plutôt qu'à la phase SCORE : une fin de
// donne manquée pendant une coupure de réseau compte quand même.
export function statsApres(s, G, prev, me) {
  if (!prev || me < 0) return null;
  const finies = G.history.slice(0, Math.max(0, G.history.length - prev.history.length));
  const partie = G.phase === "TERMINEE" && prev.phase !== "TERMINEE";
  if (!finies.length && !partie) return null;
  const prises = finies.filter((h) => h.preneur === me);
  const gagnee = partie && G.scores[me % 2] > G.scores[1 - (me % 2)];
  return {
    v: 1,
    parties: s.parties + (partie ? 1 : 0),
    victoires: s.victoires + (gagnee ? 1 : 0),
    serie: !partie ? s.serie : gagnee ? s.serie + 1 : 0,
    donnes: s.donnes + finies.length,
    prises: s.prises + prises.length,
    reussies: s.reussies + prises.filter((h) => h.reussi).length,
  };
}

export const lireStats = () => statsDepuis(lire(STATS_KEY));
export const effacerStats = () => ecrire(STATS_KEY, null);
export function compterStats(G, prev, me) {
  const s = statsApres(lireStats(), G, prev, me);
  if (s) ecrire(STATS_KEY, JSON.stringify(s));
}

// Bilan d'une équipe (0 ou 1) sur les donnes finies d'une partie (G.history).
export function bilan(history, equipe) {
  const prises = history.filter((h) => h.preneur % 2 === equipe);
  return {
    donnes: history.length,
    prises: prises.length,
    reussies: prises.filter((h) => h.reussi).length,
    // Gain d'une donne : aux preneurs si le contrat passe, sinon à la défense.
    gain: Math.max(0, ...history.filter((h) => (h.preneur % 2 === equipe) === h.reussi).map((h) => h.gain)),
  };
}
