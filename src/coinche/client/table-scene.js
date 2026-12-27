// La table de coinche dessinée avec Phaser, dans l'univers arcade SCEPI :
// tapis violet nuit, avatars avec anneau-chrono doré, bulles d'enchère,
// main en éventail, cartes lancées au centre, pli ramassé vers son
// gagnant. Elle ne décide de rien : à chaque état reçu, elle compare avec le
// précédent pour savoir quoi animer. Mouvement réduit : tout est instantané.
// Rendu net sur écran haute densité : le canevas a la taille réelle en
// pixels de l'écran (CSS × devicePixelRatio), la caméra zoome d'autant et
// les textes sont rastérisés à cette résolution ; toute la mise en page
// reste en pixels CSS.
// Cartes : les images sont recopiées une fois dans des textures carrées
// (puissance de deux) aux coins arrondis, avec mipmaps : elles restent nettes
// quelle que soit leur réduction. Le tapis est en CSS (.cg-felt).
// Éventail : chaque carte pivote autour d'un point sous la main (angle
// fixe entre deux cartes, ouverture bornée par la largeur disponible).
import * as Phaser from "phaser";
import {
  GENERALE,
  GENERALE_BELOTE,
  RANKS,
  SUITS,
  SUIT_SYMBOL,
  PLAIN_FORCE,
  TRUMP_FORCE,
  computeLegal,
  DURATION_MS,
  teamOf,
} from "../engine.js";
import { trickPause } from "../host.js";
import { EMOTES } from "../../online/tables.js";
import { fastClock } from "./horloge.js";
import { t } from "./i18n.js";
import { createMotion } from "./mouvement.js";

const CARD_PX = { w: 320, h: 491 }; // taille des images de cartes
const CARD_RATIO = CARD_PX.h / CARD_PX.w;
const POT = 512; // texture carrée puissance de deux : mipmaps possibles
const BATCH_TEXTURES = 8; // textures par lot : tous les téléphones les ont
const HALO_W = 1.4; // les liserés aussi (marge de 0,2 largeur de chaque côté)
const SHADOW_K = 1.35; // l'ombre floue déborde de la carte
const DRAG_MIN = 8; // px : en deçà, un clic ; au-delà, un glisser
const FRAME_MAX = 34; // ms : après un blocage, le mouvement reprend au lieu de sauter
// Vivacité des ressorts (voir mouvement.js).
const LIFT = 36; // carte survolée ou touchée
const FLY = 24; // carte jouée, main retriée
const DEAL = 22; // distribution
const DEAL_GAP = 28; // ms entre deux cartes distribuées
const SWEEP = 24; // pli ramassé
const COLLECT_MS = 300; // ramassage du pli, à la fin de trickPause (host.js)
const CARD_IDS = SUITS.flatMap((s) => RANKS.map((r) => r + s));
const FAN_STEP = Phaser.Math.DegToRad(6.5);
const COMPASS = [t("Sud", "South"), t("Est", "East"), t("Nord", "North"), t("Ouest", "West")]; // position vue du joueur
const COLORS = {
  text: "#fff8e8",
  ink: "#24123f",
  gold: 0xf6c62c,
  goldCss: "#f6c62c",
  danger: 0xb43c2e,
  dangerCss: "#b43c2e",
  avatar: "#351c63",
  avatarMe: "#b43c2e",
};
const FONT = '"Atkinson Hyperlegible Next", system-ui, "Segoe UI", sans-serif';

const isRed = (s) => s === "H" || s === "D";

// Symbole d'atout dans les bulles d'enchère : quatre teintes vives sur fond
// sombre (jeu « quatre couleurs » du poker en ligne), sinon ♥/♦ et ♠/♣ se
// confondent en petit.
const BUBBLE_SUIT_COLOR = { H: "#ff6b7a", D: "#5aa9ff", C: "#4fd18b", S: "#ece8f7", TA: "#f2c14e", SA: "#f2c14e" };

// roundRect du canevas 2D manque aux navigateurs mobiles anciens (Safari
// < 16, Chrome < 99) : sans lui, aucune carte ne s'affichait. Coins droits alors.
const roundRect = (ctx, x, y, w, h, r) =>
  ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);

// Main triée comme on la tient : l'atout à gauche (une fois le contrat
// connu), puis les couleurs en alternant rouge et noir ; dans chaque
// couleur, de la plus forte à la plus faible (ordre de l'atout pour l'atout).
function sortHand(hand, atout) {
  const present = SUITS.filter((s) => hand.some((c) => c.suit === s));
  const order = present.includes(atout) ? [atout] : [];
  const rest = present.filter((s) => s !== atout);
  while (rest.length) {
    const last = order[order.length - 1];
    const i = last ? rest.findIndex((s) => isRed(s) !== isRed(last)) : 0;
    order.push(rest.splice(Math.max(i, 0), 1)[0]);
  }
  const force = (c) => (c.suit === atout || atout === "TA" ? TRUMP_FORCE : PLAIN_FORCE)[c.rank];
  return hand
    .slice()
    .sort(
      (a, b) =>
        order.indexOf(a.suit) - order.indexOf(b.suit) || force(b) - force(a),
    );
}

// Petit angle stable par carte, pour un pli posé à la main.
function tilt(id) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Phaser.Math.DegToRad(((h >>> 0) % 15) - 7);
}

function initials(name) {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  const s =
    words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
  return s.toUpperCase();
}

function bidLabel(montant, atout) {
  const m =
    montant === 250
      ? t("Capot", "Capot")
      : montant === 270
        ? t("Capot beloté", "Capot + belote")
        : montant === GENERALE
          ? t("Générale", "Générale")
          : montant === GENERALE_BELOTE
            ? t("Générale belotée", "Générale + belote")
            : montant;
  return `${m} ${SUIT_SYMBOL[atout]}`;
}

// Recopie chaque carte (et le dos) dans une texture 512×512, coins arrondis
// et liseré compris ; les images n'utilisent que son cadre « f ». Plus une
// ombre floue partagée, étirée à la taille de chaque carte.
function bakeTextures(scene) {
  const { w, h } = CARD_PX;
  const rad = w * 0.07;
  for (const key of [...CARD_IDS, "back"]) {
    const c = document.createElement("canvas");
    c.width = c.height = POT;
    const ctx = c.getContext("2d");
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, 1, 1, w, h, rad);
    ctx.clip();
    ctx.drawImage(scene.textures.get(key).getSourceImage(), 1, 1, w, h);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = key === "back" ? "#ffffff55" : "#00000026";
    ctx.beginPath();
    roundRect(ctx, 2.5, 2.5, w - 3, h - 3, rad - 1.5);
    ctx.stroke();
    scene.textures.addCanvas(`c:${key}`, c).add("f", 0, 0, 0, w + 2, h + 2);
  }
  const s = document.createElement("canvas");
  s.width = s.height = 128;
  const k = 128 / SHADOW_K;
  const ctx = s.getContext("2d");
  ctx.filter = "blur(8px)";
  ctx.fillStyle = "#000";
  ctx.beginPath();
  roundRect(ctx, 64 - k / 2, 64 - k / 2, k, k, 10);
  ctx.fill();
  scene.textures.addCanvas("shadow", s);
  // Liserés dorés, à l'échelle des images de cartes : jouable, soulevée (qui
  // rayonne : contours de plus en plus larges et transparents), gagnante du pli.
  // En images : un tracé Graphics est recalculé à chaque image affichée.
  const u = w / 96; // un pixel CSS, pour une carte de taille courante
  for (const [key, rings] of [
    ["halo", [[2, 3, 0.8]]],
    ["haloUp", [[12, 6, 0.08], [9, 5, 0.14], [6, 4, 0.24], [2, 4, 1]]],
    ["haloWin", [[3, 3, 1]]],
  ]) {
    const c = document.createElement("canvas");
    c.width = w * HALO_W;
    c.height = h + w * (HALO_W - 1);
    const g = c.getContext("2d");
    g.strokeStyle = COLORS.goldCss;
    for (const [pad, width, alpha] of rings) {
      g.lineWidth = width * u;
      g.globalAlpha = alpha;
      const m = (w * (HALO_W - 1)) / 2 - pad * u;
      g.beginPath();
      roundRect(g, m, m, w + 2 * pad * u, h + 2 * pad * u, rad + pad * u);
      g.stroke();
    }
    scene.textures.addCanvas(key, c);
  }
  // Étincelle des particules : point lumineux dégradé.
  const p = document.createElement("canvas");
  p.width = p.height = 32;
  const pc = p.getContext("2d");
  const grad = pc.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "#fff");
  grad.addColorStop(0.35, "#fff8");
  grad.addColorStop(1, "#fff0");
  pc.fillStyle = grad;
  pc.fillRect(0, 0, 32, 32);
  scene.textures.addCanvas("spark", p);
}

export function createTable(parent, { me, peek = null, onPlay, onPeek, onRefuse }) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Moins d'animations : les mouvements deviennent instantanés, mais les
  // temps de lecture (pli posé, bulle) restent ceux de tout le monde.
  const dur = (ms) => (reduced ? 0 : ms);
  const motion = createMotion(reduced);
  // 2× au plus : au-delà, plus de deux fois plus de pixels à peindre pour
  // un gain invisible à distance d'écran.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Siège dont on voit la main, en bas : vous ; spectateur (me = -1) : le
  // joueur qu'il regarde (peek), ou aucun (-1, table vue depuis le siège 0).
  let view = me >= 0 ? me : (peek ?? -1);
  const posOf = (seat) => (seat - Math.max(view, 0) + 4) % 4;
  // Noms des bots (« Bot Nord ») : fixes, même quand le spectateur change de joueur.
  const compassOf = (seat) => COMPASS[(seat - Math.max(me, 0) + 4) % 4];

  let scene = null;
  let G = null;
  let queued = null; // dernier état reçu avant la fin du chargement
  let focusId = null;
  let hoverId = null;
  let touchSel = null; // carte soulevée d'un premier toucher (voir handCard)
  let blockedUntil = 0;
  let timer = null; // { start, total } : fenêtre de temps en cours
  let L = null; // mise en page courante

  const hand = new Map(); // id → { box, halo, img, shadow }
  const trick = new Map(); // id → carte posée au centre (conteneur)
  let sweeping = [];
  let seatObjs = [];
  let seatSigs = [];
  const fans = []; // dos des cartes de chaque siège : { box, imgs }
  const lastBubble = [];
  let ring = null; // anneau-chrono, redessiné à chaque image

  const txt = (x, y, str, style) =>
    scene.add.text(x, y, str, { fontFamily: FONT, resolution: dpr, ...style });

  // Textes et dessins des sièges : préparés une fois, puis posés comme de
  // simples images. Les recréer à chaque coup faisait sauter des images.
  const labels = new Map(); // texte + style → Text hors de la scène
  const metrics = new Map(); // police mesurée une fois par taille (lent sur téléphone)
  const label = (x, y, str, style) => {
    const key = str + JSON.stringify(style);
    let src = labels.get(key);
    if (!src) {
      const font = `${style.fontStyle} ${style.fontSize}`;
      src = scene.make.text(
        { text: str, style: { fontFamily: FONT, resolution: dpr, metrics: metrics.get(font), ...style } },
        false,
      );
      metrics.set(font, src.getTextMetrics());
      src.frame.source.resolution = 1; // sinon l'image est réduite deux fois
      labels.set(key, src);
    }
    return scene.add.image(x, y, src.texture.key).setDisplaySize(src.width, src.height);
  };
  const drawing = (key, w, h, paint) => {
    if (!scene.textures.exists(key)) {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * dpr);
      c.height = Math.ceil(h * dpr);
      const g = c.getContext("2d");
      g.scale(c.width / w, c.height / h);
      g.translate(w / 2, h / 2);
      paint(g);
      scene.textures.addCanvas(key, c);
    }
    return scene.add.image(0, 0, key).setDisplaySize(w, h);
  };
  const circle = (g, y, r) => {
    g.beginPath();
    g.arc(0, y, r, 0, Math.PI * 2);
  };
  const avatar = (mine, active) =>
    drawing(`avatar${L.r}${mine}${active}`, L.r * 2 + 10, L.r * 2 + 10, (g) => {
      g.fillStyle = "#00000059";
      circle(g, 3, L.r + 1);
      g.fill();
      g.fillStyle = mine ? COLORS.avatarMe : COLORS.avatar;
      circle(g, 0, L.r);
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = active ? COLORS.goldCss : "#ffffff2e";
      g.stroke();
    });
  const chipDisc = () =>
    drawing("chip", 22, 22, (g) => {
      g.fillStyle = COLORS.goldCss;
      circle(g, 0, 10);
      g.fill();
    });
  const pill = (w, h, { alert, lead }) =>
    drawing(`pill${w}x${h}${!!alert}${!!lead}`, w + 4, h + 4, (g) => {
      g.fillStyle = alert ? COLORS.dangerCss : "#180a2e";
      g.beginPath();
      roundRect(g, -w / 2, -h / 2, w, h, h / 2);
      g.fill();
      if (alert) return;
      g.lineWidth = lead ? 1.5 : 1;
      g.strokeStyle = lead ? COLORS.goldCss : "#ffffff29";
      g.stroke();
    });

  // ---- Mise en page (pixels CSS) ------------------------------------------

  function layout() {
    const W = parent.clientWidth || 800;
    const H = parent.clientHeight || 500;
    const portrait = W < H * 0.9;
    // Téléphone en paysage : peu de hauteur, beaucoup de largeur.
    const low = !portrait && H < 500;
    const cardH = Math.round(
      Math.max(84, Math.min(H * 0.26, 210, portrait ? W * 0.24 * CARD_RATIO : 999)),
    );
    const cardW = cardH / CARD_RATIO;
    const r = Math.round(Math.max(20, Math.min(30, Math.min(W, H) * 0.035)));
    const top = 10;
    const bottom = H - cardH * 0.72;
    const left = 10;
    const right = W - 10;
    const cx = W / 2;
    const cy = (top + bottom) / 2;
    const tableH = bottom - top;
    const handY = H - cardH * 0.56 - 10;
    // Haut de la main, cartes jouables soulevées comprises.
    const handTop = handY - cardH * 0.74;
    // Pli en croix (d : demi-écart vertical) : il doit tenir entre Nord
    // (avatar, nom et dos de cartes : ~3,6 r sous le haut) et la main, ce
    // qui borne sa taille sur un écran peu haut (téléphone en paysage, où le
    // nom de Nord passe à gauche de l'avatar : ~2,6 r).
    const northBottom = top + 10 + r * (low ? 2.6 : 3.6);
    const trickH = Math.round(
      Math.max(
        56,
        Math.min(
          tableH * 0.3,
          // Portrait : le tapis est haut et presque vide, le pli peut grandir.
          (right - left) * (portrait ? 0.19 : 0.14) * CARD_RATIO,
          150,
          (cy - northBottom) / 1.05,
          (handTop - cy) / 1.05,
        ),
      ),
    );
    const trickW = trickH / CARD_RATIO;
    const d = trickH * 0.55;
    // Éventail : rayon proportionnel à la carte, ouverture bornée. En
    // paysage sur téléphone, plus plat : les cartes du bout ne sortent plus
    // de l'écran et chacune dépasse de ~0,8 carte (voir fanSlot).
    const R = cardH * (low ? 7 : 4);
    // Écran étroit (téléphone) : l'éventail va presque jusqu'aux bords,
    // chaque carte dépasse davantage de sa voisine (plus facile à toucher) ;
    // le coin de la carte de gauche reste à l'écran.
    const avail = Math.max(0, W - cardW * (portrait ? 1.1 : 1.7) - 24);
    const maxSpread = 2 * Math.asin(Math.min(1, avail / (2 * R)));
    const sideY = cy - (portrait ? tableH * 0.18 : 0);
    // Vous : au-dessus de l'éventail, à gauche ; sur un écran peu haut
    // (téléphone en paysage) cette place chevaucherait Ouest : coin bas
    // gauche, à côté de la main.
    let mine = { x: left + r + 18, y: Math.min(bottom - r - 14, handTop - r - 8) };
    if (mine.y - sideY < 2 * r + 34) mine = { x: left + r + 12, y: H - r - 14 };
    return {
      W,
      H,
      low,
      portrait,
      cx,
      cy,
      top,
      bottom,
      left,
      right,
      r,
      cardH,
      cardW,
      trickH,
      trickW,
      R,
      maxSpread,
      handY,
      seat: [
        // Vous ou le joueur regardé (voir mine) ; spectateur sans main : le
        // joueur Sud en bas au centre, comme Nord en haut.
        view < 0 ? { x: cx, y: bottom - r - 10 } : mine,
        { x: right - r - 14, y: sideY },
        { x: cx, y: top + r + 10 },
        { x: left + r + 14, y: sideY },
      ],
      slot: [
        { x: cx, y: cy + d },
        { x: cx + trickW * 1.12, y: cy },
        { x: cx, y: cy - d },
        { x: cx - trickW * 1.12, y: cy },
      ],
    };
  }

  // ---- Tapis (CSS, sous le canevas) ----------------------------------------

  const felt = document.createElement("div");
  felt.className = "cg-felt";
  parent.prepend(felt);

  function drawTable() {
    const w = L.right - L.left;
    const h = L.bottom - L.top;
    Object.assign(felt.style, {
      left: `${L.left}px`,
      top: `${L.top}px`,
      width: `${w}px`,
      height: `${h}px`,
      borderRadius: `${Math.min(h / 2, w / 2, 160)}px`,
    });
    felt.style.setProperty("--logo", `${Math.round(Math.min(h * 0.42, 190))}px`);
  }

  // ---- Cartes : ombre douce + image (tailles en pixels CSS) -----------------

  const sizeHalo = (halo, w, h) => halo.setDisplaySize(w * HALO_W, h + w * (HALO_W - 1));

  function sizeCard(box, w, h) {
    box.img.setDisplaySize(w, h);
    box.shadow.setDisplaySize(w * SHADOW_K, h * SHADOW_K).setPosition(0, h * 0.045);
  }

  function cardBox(id, w, h) {
    const shadow = scene.add.image(0, 0, "shadow").setAlpha(0.55);
    const img = scene.add.image(0, 0, `c:${id}`, "f");
    const box = scene.add.container(0, 0, [shadow, img]);
    box.id = id;
    box.img = img;
    box.shadow = shadow;
    sizeCard(box, w, h);
    return box;
  }

  // ---- Sièges : avatar, nom, bulle, dos des cartes ---------------------------

  // Bulle à côté d'un siège : ses annonces pendant les enchères ; ensuite,
  // le contrat reste affiché près du preneur (belote comprise) et
  // « Coinche » / « Surcoinche » près de qui l'a dit, toute la donne.
  function bubbleText(seat) {
    const c = G.contract;
    if (c?.surcoincheur === seat && c.surcoincheur !== c.preneur)
      return { t: "Surcoinche", alert: true };
    if (c?.coincheur === seat) return { t: "Coinche", alert: true };
    const bidding = G.phase === "ENCHERES" || G.phase === "SURCOINCHE";
    // Belote (preneur ou partenaire) : bulle chez son détenteur, bien
    // visible (le contrat reste affiché en haut de l'écran).
    if (G.belote.holder === seat && !bidding && G.belote.beloteDeclared)
      return {
        t: G.belote.rebeloteDeclared ? t("Rebelote ! +20", "Rebelote! +20") : t("Belote !", "Belote!"),
        lead: true,
      };
    if (c?.preneur === seat && (bidding || G.phase === "JEU" || G.phase === "SCORE")) {
      const t = bidLabel(c.montant, c.atout) + (G.multiplicateur > 1 ? ` ×${G.multiplicateur}` : "");
      return { t, suit: c.atout, lead: true };
    }
    if (!bidding) return null;
    const e = G.bidLog.filter((x) => x.seat === seat).pop();
    if (!e) return G.parole === seat ? { t: "Parole" } : null;
    return e.montant ? { t: bidLabel(e.montant, e.atout), suit: e.atout } : { t: t("Passe", "Pass") };
  }

  // Où un siège tient ses cartes : entre son avatar et le centre de la table,
  // le haut des cartes vers le joueur.
  function heldAt(pos) {
    const w = L.r * 1.1;
    const dir = [[0, -1], [-1, 0], [0, 1], [1, 0]][pos];
    const off = L.r + w * 1.1;
    return {
      x: L.seat[pos].x + dir[0] * off,
      y: L.seat[pos].y + dir[1] * off,
      rotation: [Math.PI, Math.PI / 2, 0, -Math.PI / 2][pos],
      w,
    };
  }

  // Dos des cartes restantes, en petit éventail qui s'ouvre à la donne et se
  // resserre à chaque carte jouée. force : mise en page changée, sans animer.
  function drawFan(seat, force, deal) {
    if (force) {
      fans[seat]?.box.destroy();
      fans[seat] = null;
    }
    if (seat === view) return;
    const { x, y, rotation, w } = heldAt(posOf(seat));
    const fan = (fans[seat] ||= {
      box: scene.add.container(x, y).setRotation(rotation).setDepth(7.5),
      imgs: [],
    });
    const n = G.hands[seat].length;
    if (deal) while (fan.imgs.length) fan.imgs.pop().destroy();
    if (fan.imgs.length === n) return;
    while (fan.imgs.length > n) fan.imgs.pop().destroy();
    while (fan.imgs.length < n) {
      const img = scene.add.image(0, 0, "c:back", "f").setDisplaySize(w, w * CARD_RATIO);
      if (deal && !reduced) img.setAlpha(0);
      fan.box.add(img);
      fan.imgs.push(img);
    }
    fan.imgs.forEach((img, i) => {
      const a = (i - (n - 1) / 2) * 0.13;
      const to = { x: Math.sin(a) * w * 2.2, y: (1 - Math.cos(a)) * w * 2.2, rotation: a, alpha: 1 };
      if (force) Object.assign(img, to);
      else motion.glide(img, to, DEAL, deal ? i * DEAL_GAP : 0);
    });
  }

  // Un siège n'est redessiné que si ce qu'il montre a changé.
  function drawSeats(force, deal) {
    for (let seat = 0; seat < 4; seat++) {
      drawFan(seat, force, deal);
      const pos = posOf(seat);
      const { x, y } = L.seat[pos];
      const active =
        (G.phase === "ENCHERES" || G.phase === "JEU") && G.joueurActif === seat;
      const b = bubbleText(seat);
      const sig = JSON.stringify([active, G.donneur === seat, G.seats[seat], b]);
      if (!force && sig === seatSigs[seat]) continue;
      seatSigs[seat] = sig;
      seatObjs[seat]?.destroy();
      const bot = G.seats[seat].type === "bot";
      // Bot d'origine : « Bot Nord » ; bot qui remplace un joueur parti :
      // son pseudo marqué « (bot) » (voir devenirBot dans game.js).
      const name =
        seat === me
          ? t("Toi", "You")
          : bot && G.seats[seat].name === "Ordinateur"
            ? `Bot ${compassOf(seat)}`
            : G.seats[seat].name;
      const box = scene.add.container(x, y).setDepth(8);

      box.add(avatar(seat === me, active));
      // Spectateur : toucher l'avatar montre la main de ce joueur.
      if (onPeek && seat !== view) {
        const hit = scene.add.zone(0, 0, L.r * 2.4, L.r * 2.4);
        hit.setInteractive({ useHandCursor: true }).on("pointerup", () => setView(seat));
        box.add(hit);
      }
      box.add(
        label(0, 0, seat === me ? t("Toi", "You") : bot ? t("IA", "AI") : initials(name), {
          // Pas sous 12 px : « Toi » tombait à 10 px au téléphone (r = 20).
          fontSize: `${Math.max(12, Math.round(L.r * (seat === me ? 0.5 : 0.62)))}px`,
          fontStyle: "bold",
          color: COLORS.text,
        }).setOrigin(0.5),
      );
      if (seat !== me) {
        // Nord : nom à gauche de l'avatar, sinon ses cartes ou le pli le recouvrent.
        const aside = pos === 2;
        box.add(
          label(aside ? -(L.r + 8) : 0, aside ? 0 : L.r + 4, name, {
            fontSize: "12px",
            fontStyle: "bold",
            color: active ? COLORS.goldCss : COLORS.text,
            stroke: "#180a2e",
            strokeThickness: 3,
          }).setOrigin(aside ? 1 : 0.5, aside ? 0.5 : 0),
        );
      }

      if (G.donneur === seat) {
        const px = L.r * 0.75;
        const py = -L.r * 0.75;
        box.add(chipDisc().setPosition(px, py));
        box.add(
          label(px, py, "D", {
            fontSize: "12px",
            fontStyle: "bold",
            color: COLORS.ink,
          }).setOrigin(0.5),
        );
      }

      if (b) {
        const style = {
          fontSize: "13px",
          fontStyle: "bold",
          color: b.alert ? "#ffffff" : b.lead ? COLORS.goldCss : b.suit ? COLORS.text : "#cabde3",
        };
        // Bulle sombre fondue dans le tapis ; seul le symbole d'atout, plus
        // grand, prend sa couleur, entre le montant et l'éventuel « ×2 ».
        const parts = b.suit ? b.t.split(SUIT_SYMBOL[b.suit]) : [b.t];
        const pieces = parts.flatMap((p, i) => [
          ...(i ? [label(0, 0, SUIT_SYMBOL[b.suit], { ...style, fontSize: "17px", color: BUBBLE_SUIT_COLOR[b.suit] })] : []),
          ...(p ? [label(0, 0, p, style)] : []),
        ]);
        const lw = pieces.reduce((w, p) => w + p.displayWidth, 0);
        let px = -lw / 2;
        for (const p of pieces) {
          p.setOrigin(0, 0.5).setX(px);
          px += p.displayWidth;
        }
        const words = scene.add.container(0, 0, pieces);
        const bw = Math.round(lw) + 22;
        const bh = Math.round(Math.max(...pieces.map((p) => p.displayHeight))) + 8;
        // À côté de l'avatar, du côté du centre de la table.
        // Est et Ouest : au-dessus de l'avatar, sinon la bulle couvre leurs
        // cartes, et le panneau d'enchères la bulle ; elle reste dans l'écran.
        const side = pos === 1 ? -1 : 1;
        const above = pos === 1 || pos === 3;
        const bx = above
          ? Math.min(Math.max(0, L.left + bw / 2 - x), L.right - bw / 2 - x)
          : side * (L.r + 10 + bw / 2);
        const by = above ? -(L.r + bh / 2 + 6) : pos === 2 ? 0 : -L.r * 0.2;
        const bubble = scene.add.container(bx, by, [pill(bw, bh, b), words]);
        box.add(bubble);
        // Nouvelle bulle : petite apparition.
        if (!reduced && lastBubble[seat] !== b.t) {
          bubble.setAlpha(0).setScale(0.85);
          motion.glide(bubble, { alpha: 1, scale: 1 }, LIFT);
        }
      }
      lastBubble[seat] = b?.t;
      seatObjs[seat] = box;
    }
  }

  // Anneau-chrono autour de l'avatar actif : vérifié à chaque image, retracé
  // dès qu'il a bougé d'un dixième de degré : il se vide sans à-coups.
  let ringKey = "";
  function drawRing() {
    let frac = 0;
    let key = "";
    if (G && L && timer?.total && (G.phase === "ENCHERES" || G.phase === "JEU")) {
      frac = Math.max(
        0,
        Math.min(1, (timer.start + timer.total - performance.now()) / timer.total),
      );
      key = `${G.joueurActif}/${Math.round(frac * 3600)}/${L.W}x${L.H}`;
    }
    if (key === ringKey) return;
    ringKey = key;
    ring.clear();
    if (!key) return;
    const { x, y } = L.seat[posOf(G.joueurActif)];
    ring.lineStyle(4, frac < 0.2 ? COLORS.danger : COLORS.gold, 1);
    ring.beginPath();
    ring.arc(x, y, L.r + 5, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ring.strokePath();
  }

  // ---- Main du joueur : éventail --------------------------------------------

  function myTurnToPlay() {
    return G.phase === "JEU" && G.joueurActif === me;
  }

  function fanSlot(i, n) {
    // Pas en pixels aussi : ~0,8 carte visible par carte (éventail plat en
    // paysage sur téléphone) ; ailleurs FAN_STEP ou l'ouverture bornent.
    const step =
      n > 1 ? Math.min(FAN_STEP, (L.cardW * 0.8) / L.R, L.maxSpread / (n - 1)) : 0;
    const a = (i - (n - 1) / 2) * step;
    return {
      x: L.cx + Math.sin(a) * L.R,
      y: L.handY + (1 - Math.cos(a)) * L.R,
      a,
    };
  }

  // Main triée et cartes jouables : calculées une fois par état reçu, pas à
  // chaque survol (placeHand est rappelé à chaque entrée/sortie de carte).
  let cacheFor = null;
  let sorted = [];
  let legal = null; // ids jouables, ou null hors de votre tour de jeu
  function handState() {
    if (cacheFor !== G) {
      cacheFor = G;
      // Aux enchères, l'atout de votre propre dernière annonce (ou remontée) :
      // la main ne bouge pas à chaque annonce des autres. Au jeu, le contrat.
      const atout =
        G.phase === "ENCHERES"
          ? G.bidLog.filter((e) => e.seat === view && e.atout).pop()?.atout
          : G.contract?.atout;
      sorted = sortHand((G.hands[view] || []).filter(Boolean), atout);
      legal = myTurnToPlay()
        ? new Set(computeLegal(sorted, G.pliCourant, G.contract.atout, me).map((c) => c.id))
        : null;
    }
    return { cards: sorted, legal };
  }

  const isPlayable = (id) =>
    G && performance.now() >= blockedUntil && !!handState().legal?.has(id);

  // Carte touchée à ton tour mais interdite par les règles : dire pourquoi
  // (hud.js). Rien pendant qu'on ramasse le pli, ni hors de ton tour.
  const refuse = (id) => {
    if (performance.now() < blockedUntil) return;
    const { legal } = handState();
    if (legal && !legal.has(id)) onRefuse(id);
  };

  // Carte de la main : clic pour la jouer, ou glisser-déposer vers le tapis
  // (lâchée au-dessus de la main : jouée ; sinon elle reprend sa place).
  function handCard(id) {
    const box = cardBox(id, L.cardW, L.cardH);
    // Liserés : jouable, et rayonnement de la carte soulevée, en fondu.
    const halo = scene.add.image(0, 0, "halo").setAlpha(0);
    const glow = scene.add.image(0, 0, "haloUp").setAlpha(0);
    box.addAt([halo, glow], 1);
    // Carte injouable assombrie (0x8a8499), de 0 à 1.
    let dim = 0;
    Object.defineProperty(box, "dim", {
      get: () => dim,
      set: (v) => {
        dim = v;
        const c = (k) => Math.round(255 - k * Phaser.Math.Clamp(v, 0, 1));
        box.img.setTint((c(117) << 16) | (c(123) << 8) | c(102));
      },
    });
    // Zone de survol fixe, à la place de la carte au repos (étendue vers le
    // haut pour couvrir la carte soulevée) : la carte bouge, pas sa zone.
    // Sinon, soulevée, elle glisserait sous le curseur au profit de sa
    // voisine, qui se soulèverait à son tour, et ainsi de suite.
    const zone = scene.add.zone(0, 0, 1, 1);
    const o = { box, halo, glow, zone, index: -1, key: null };
    // La carte part vers le tapis sans attendre la réponse du serveur.
    const send = () => {
      o.key = null;
      o.sent = true;
      motion.glide(box, { ...L.slot[posOf(me)], rotation: tilt(id), scale: L.trickW / L.cardW }, FLY);
      motion.glide(halo, { alpha: 0 }, LIFT);
      motion.glide(glow, { alpha: 0 }, LIFT);
      onPlay(id);
      // Coup refusé (réseau, délai) : la carte reprend sa place.
      scene.time.delayedCall(800, () => {
        o.sent = false;
        if (hand.get(id) === o) placeHand(false);
      });
    };
    o.send = send;
    zone.setInteractive({ useHandCursor: me >= 0, draggable: me >= 0 }); // spectateur : main à regarder seulement
    zone.on("pointerover", () => {
      hoverId = id;
      placeHand(false);
    });
    zone.on("pointerout", () => {
      if (hoverId === id) hoverId = null;
      if (!o.drag) placeHand(false);
    });
    zone.on("pointerup", (pointer) => {
      if (pointer.getDistance() > DRAG_MIN) return; // fin de glisser : voir dragend
      // Second toucher sur la carte déjà soulevée, là où sa voisine de droite
      // la recouvre dans la pile des zones : c'est elle qu'on joue. (Phaser
      // choisit la zone touchée par son rang dans la liste d'affichage, où
      // les zones invisibles n'ont pas de place : la profondeur n'y change
      // rien. Sans ce détour, la carte la plus à gauche, qui ne dépasse que
      // d'une bande étroite, était presque impossible à poser.)
      const sel = touchSel && touchSel !== id && hand.get(touchSel);
      if (
        pointer.wasTouch &&
        sel &&
        isPlayable(touchSel) &&
        scene.input.hitTestPointer(pointer).includes(sel.zone)
      ) {
        sel.send();
        return;
      }
      if (!isPlayable(id)) return refuse(id);
      // Au doigt, pas de survol pour voir la carte avant : un premier
      // toucher la soulève, un second la joue (ou la glisser vers le tapis).
      if (pointer.wasTouch && touchSel !== id) {
        touchSel = id;
        placeHand(false);
        return;
      }
      send();
    });
    zone.on("dragstart", (pointer) => {
      if (!isPlayable(id)) return;
      motion.stop(box);
      o.key = null; // déplacée à la main : à replacer ensuite
      o.drag = { dx: box.x - pointer.worldX, dy: box.y - pointer.worldY };
      box.setDepth(90);
      // La distribution a pu être coupée en route : tout revient à l'endroit.
      motion.glide(box, { rotation: 0, scale: 1.06, alpha: 1, dim: 0 }, LIFT);
    });
    zone.on("drag", (pointer) => {
      if (!o.drag) return;
      if (!o.drag.raw) box.setPosition(pointer.worldX + o.drag.dx, pointer.worldY + o.drag.dy);
      // Vitesse lissée (px/ms) : un geste vif vers le tapis joue
      // la carte même lâchée tôt, comme une carte qu'on lance.
      const now = performance.now();
      const { x = box.x, y = box.y, t = now - 16 } = o.drag;
      const ms = Math.max(now - t, 1);
      o.drag.vx = 0.6 * ((box.x - x) / ms) + 0.4 * (o.drag.vx || 0);
      o.drag.vy = 0.6 * ((box.y - y) / ms) + 0.4 * (o.drag.vy || 0);
      Object.assign(o.drag, { x: box.x, y: box.y, t: now });
    });
    zone.on("dragend", () => {
      if (!o.drag) return refuse(id);
      // Doigt immobile avant de lâcher : plus d'élan.
      const live = performance.now() - o.drag.t < 80;
      const flick =
        o.drag.vy < -0.8 &&
        live &&
        box.y < L.handY - L.cardH * 0.2;
      // Lâchée en mouvement, la carte continue sur l'élan du doigt.
      if (live) motion.push(box, { x: o.drag.vx * 1000, y: o.drag.vy * 1000 });
      o.drag = null;
      if ((flick || box.y < L.handY - L.cardH * 0.75) && isPlayable(id)) {
        send();
      } else placeHand(false);
    });
    return o;
  }

  // Carte distribuée face cachée, retournée en chemin.
  function flip(box, id, delay) {
    const turn = (tween) => {
      if (!box.active) return; // jouée ou main changée entre-temps
      const f = tween.getValue(); // de -1 (dos) à 1 (face)
      box.img.setTexture(f < 0 ? "c:back" : `c:${id}`, "f");
      sizeCard(box, L.cardW * Math.abs(f), L.cardH);
    };
    box.img.setTexture("c:back", "f");
    scene.tweens.addCounter({
      from: -1,
      to: 1,
      delay,
      duration: 180,
      ease: "Sine.easeInOut",
      onUpdate: turn,
      onComplete: turn,
    });
  }

  function dropCard(o) {
    motion.stop(o.box);
    o.box.destroy();
    o.zone.destroy();
  }

  function placeHand(animateDeal) {
    const { cards, legal } = handState();
    const ids = new Set(cards.map((c) => c.id));
    for (const [id, o] of hand)
      if (!ids.has(id)) {
        dropCard(o);
        hand.delete(id);
      }
    const n = cards.length;
    const dealer = L.seat[posOf(G.donneur)];
    cards.forEach((c, i) => {
      let o = hand.get(c.id);
      const fresh = !o;
      if (fresh) {
        o = handCard(c.id);
        hand.set(c.id, o);
      }
      if (o.drag || o.sent) return;
      const moved = !fresh && o.index !== i; // main retriée (atout connu)
      o.index = i;
      const isLegal = legal ? legal.has(c.id) : false;
      const lifted =
        isLegal && (hoverId === c.id || focusId === c.id || touchSel === c.id);
      // Rien n'a changé pour cette carte : ni retracé ni ré-animé.
      const key = `${i}/${n}/${isLegal}/${lifted}/${!!legal}/${L.W}x${L.H}`;
      if (o.key === key) return;
      o.key = key;
      sizeCard(o.box, L.cardW, L.cardH);
      // Liseré doré des cartes jouables ; la carte survolée rayonne en plus.
      sizeHalo(o.halo, L.cardW, L.cardH);
      sizeHalo(o.glow, L.cardW, L.cardH);
      motion.glide(o.halo, { alpha: isLegal ? 1 : 0 }, LIFT);
      motion.glide(o.glow, { alpha: lifted && !reduced ? 1 : 0 }, LIFT);
      motion.glide(o.box.shadow, { alpha: lifted ? 0.75 : 0.55 }, LIFT);
      const s = fanSlot(i, n);
      const lift = (isLegal ? L.cardH * 0.14 : 0) + (lifted ? L.cardH * 0.1 : 0);
      const x = s.x + Math.sin(s.a) * lift;
      const y =
        s.y - Math.cos(s.a) * lift + (legal && !isLegal ? L.cardH * 0.05 : 0);
      o.box.setDepth(30 + i + (lifted ? 20 : 0));
      // Zone de survol : place au repos + hauteur du soulèvement maximal ;
      // son ordre ne change jamais (la plus à droite est dessus).
      const up = L.cardH * 0.12;
      o.zone
        .setSize(L.cardW, L.cardH + 2 * up)
        .setPosition(s.x + Math.sin(s.a) * up, s.y - Math.cos(s.a) * up)
        .setRotation(s.a)
        .setDepth(30 + i);
      const goal = { x, y, rotation: s.a, scale: lifted ? 1.04 : 1, alpha: 1, dim: legal && !isLegal ? 1 : 0 };
      if (fresh && animateDeal && !reduced) {
        o.box.setPosition(dealer.x, dealer.y).setScale(0.3); // petit paquet chez le donneur
        motion.glide(o.box, goal, DEAL, i * DEAL_GAP);
        flip(o.box, c.id, i * DEAL_GAP + 40);
      } else if (fresh) Object.assign(o.box, goal);
      else motion.glide(o.box, goal, moved ? FLY : LIFT);
    });
  }


  // ---- Pli ------------------------------------------------------------------------

  // Carte jouée : glisse depuis votre main (en gardant son élan) ou depuis les
  // cartes du siège, et se pose de biais à sa place.
  function flyIn(entry) {
    const { siege, carte } = entry;
    const pos = posOf(siege);
    const from = hand.get(carte.id)?.box;
    const start = from ?? heldAt(pos);
    const end = tilt(carte.id);
    const box = cardBox(carte.id, L.trickW, L.trickH)
      .setPosition(start.x, start.y)
      .setDepth(10 + trick.size)
      // D'un siège : un léger pivot suffit, un quart de tour en vol se voyait trop.
      .setRotation(from ? from.rotation : end + Math.sin(start.rotation) * 0.35)
      .setScale(from ? (L.cardW * from.scale) / L.trickW : 0.6);
    if (from) motion.push(box, { x: motion.speed(from, "x"), y: motion.speed(from, "y") });
    motion.glide(box, { ...L.slot[pos], rotation: end, scale: 1 }, FLY);
    trick.set(carte.id, box);
  }

  // Pli complet : gagnant en évidence, puis ramassé vers son avatar.
  function collect(lastTrick) {
    const ids = lastTrick.cards.map((e) => e.carte.id);
    const boxes = ids.map((id) => trick.get(id)).filter(Boolean);
    ids.forEach((id) => trick.delete(id));
    sweeping.push(...boxes);
    const hold = trickPause(G) - COLLECT_MS; // gagnant en évidence
    blockedUntil = performance.now() + hold + dur(COLLECT_MS);
    const winner = lastTrick.cards.find((e) => e.siege === lastTrick.winnerSeat);
    const top = boxes.find((b) => b.id === winner?.carte.id);
    scene.time.delayedCall(220, () => {
      if (!top?.active) return;
      top.setDepth(15);
      const halo = scene.add.image(0, 0, "haloWin").setAlpha(0);
      top.addAt(halo, 1);
      sizeHalo(halo, L.trickW, L.trickH);
      motion.glide(halo, { alpha: 1 }, LIFT);
      motion.push(top, { scale: 3.5 }); // gonfle de 8 % puis se repose
      if (teamOf(lastTrick.winnerSeat) === teamOf(me)) burst(top.x, top.y, 16);
    });
    scene.time.delayedCall(hold, () => {
      const { x, y } = L.seat[posOf(lastTrick.winnerSeat)];
      for (const b of boxes) if (b.active) motion.glide(b, { x, y, scale: 0.3, alpha: 0 }, SWEEP);
      scene.time.delayedCall(dur(COLLECT_MS + 100), () => {
        boxes.forEach((b) => b.destroy());
        sweeping = sweeping.filter((o) => !boxes.includes(o));
      });
    });
  }

  function clearTrick() {
    trick.forEach((b) => b.destroy());
    trick.clear();
    sweeping.forEach((o) => o.destroy());
    sweeping = [];
  }

  // ---- Mise à jour ----------------------------------------------------------------

  // Chaque fenêtre (tour, surcoinche) démarre à sa réception ; après un pli
  // complet, elle attend que la table l'ait ramassé (comme l'hôte).
  function startTimer(prev) {
    if (prev && G.tour === prev.tour && timer) return;
    timer = {
      start: performance.now() + trickPause(G),
      total: DURATION_MS[G.phase] || 0,
    };
  }

  function apply(next) {
    const prev = G;
    G = next;
    if (!myTurnToPlay()) touchSel = null;
    startTimer(prev);
    const newDonne = !prev || prev.donneNumero !== G.donneNumero;
    if (newDonne) {
      clearTrick();
      hand.forEach(dropCard);
      hand.clear();
      // Reprise en cours de pli (rechargement, reconnexion).
      if (!prev) G.pliCourant.forEach(flyIn);
    } else {
      const trickDone = G.plisJoues > prev.plisJoues;
      const shown = [...(trickDone ? G.lastTrick.cards : []), ...G.pliCourant];
      for (const e of shown) if (!trick.has(e.carte.id)) flyIn(e);
      if (trickDone) collect(G.lastTrick);
    }
    placeHand(newDonne);
    drawSeats(false, newDonne);
    if (!prev || reduced) return;
    // Coinche, surcoinche : la table tremble.
    const c = G.contract;
    if (
      (c?.coinche && !prev.contract?.coinche) ||
      (c?.surcoinche && !prev.contract?.surcoinche)
    )
      scene.cameras.main.shake(320, 0.006);
    // Donne gagnée par notre camp : pluie d'étincelles.
    const r = G.dernierResultat;
    if (G.phase === "SCORE" && prev.phase !== "SCORE" && r) {
      const winners = r.reussi ? r.preneurs : 1 - r.preneurs;
      if (winners === teamOf(me)) burst(L.cx, L.cy, 60, 1.6);
    }
  }

  // Gerbe d'étincelles dorées et vertes (système de particules de Phaser).
  function burst(x, y, count, power = 1) {
    if (reduced) return;
    const e = scene.add
      .particles(x, y, "spark", {
        speed: { min: 90 * power, max: 280 * power },
        angle: { min: 0, max: 360 },
        lifespan: { min: 500, max: 900 },
        scale: { start: 0.55, end: 0 },
        alpha: { start: 1, end: 0 },
        gravityY: 260,
        tint: [COLORS.gold, COLORS.gold, 0x8be04e, 0xffffff],
        blendMode: "ADD",
        emitting: false,
      })
      .setDepth(80);
    e.explode(count);
    scene.time.delayedCall(1000, () => e.destroy());
  }

  function setView(seat) {
    view = seat;
    onPeek(seat);
    hand.forEach(dropCard);
    hand.clear();
    cacheFor = null;
    relayout(); // sièges, main et pli replacés autour du nouveau joueur
  }

  function relayout() {
    if (!scene) return;
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (!w || !h) return;
    scene.scale.resize(w * dpr, h * dpr);
    scene.cameras.main.setSize(w * dpr, h * dpr);
    L = layout();
    // Hauteur occupée par l'éventail, et par votre avatar s'il est posé
    // dessus (portrait) : la barre d'enchères se pose au-dessus, votre chrono
    // reste visible.
    parent.parentElement?.style.setProperty(
      "--cg-hand",
      `${Math.round(Math.max(L.cardH * 1.25 + 12, L.H - L.seat[0].y + L.r + 10))}px`,
    );
    // Centre du tapis, compté depuis le bas comme --cg-hand (le haut du
    // canevas est sous la barre de jeu) : le panneau d'enchères s'y centre.
    parent.parentElement?.style.setProperty("--cg-mid", `${Math.round(L.H - L.cy)}px`);
    drawTable();
    if (!G) return;
    drawSeats(true);
    placeHand(false);
    for (const [id, box] of trick) {
      const e = G.pliCourant.find((x) => x.carte.id === id);
      if (!e) continue;
      const to = L.slot[posOf(e.siege)];
      motion.stop(box);
      sizeCard(box.setPosition(to.x, to.y).setRotation(tilt(id)).setScale(1), L.trickW, L.trickH);
    }
  }

  // Émoticône et son texte (voir showEmote).
  const emoteParts = (emote) => [
    label(0, 0, emote, { fontSize: `${Math.round(L.r * 1.5)}px` }).setOrigin(0.5, 1),
    label(0, 2, (EMOTES.get(emote) || "").toUpperCase(), {
      fontSize: `${Math.max(12, Math.round(L.r * 0.6))}px`, // lisible au téléphone (r = 20)
      fontStyle: "900 italic",
      color: COLORS.goldCss,
      stroke: COLORS.ink,
      strokeThickness: 4,
    }).setOrigin(0.5, 0),
  ];

  // Tout ce qui serait préparé en pleine partie, et y ferait sauter des
  // images, l'est pendant le chargement : émoticônes, et shaders de Phaser
  // (un par nombre de textures dans un lot, compilé à la première utilisation).
  function warmUp() {
    for (const emote of EMOTES.keys()) emoteParts(emote).forEach((o) => o.destroy());
    // Les bulles d'enchère courantes (mêmes styles que drawSeats).
    const bubble = { fontSize: "13px", fontStyle: "bold" };
    const warm = (str, style) => label(0, 0, str, style).destroy();
    for (const color of [COLORS.text, COLORS.goldCss]) {
      for (let m = 80; m <= 160; m += 10) warm(`${m} `, { ...bubble, color });
      for (const s in BUBBLE_SUIT_COLOR)
        warm(SUIT_SYMBOL[s], { ...bubble, color: BUBBLE_SUIT_COLOR[s], fontSize: "17px" });
    }
    warm(t("Passe", "Pass"), { ...bubble, color: "#cabde3" });
    for (const s of ["Coinche", "Surcoinche"]) warm(s, { ...bubble, color: "#ffffff" });
    const nodes = scene.renderer.renderNodes; // absent sans WebGL
    if (!nodes) return;
    nodes.setMaxParallelTextureUnits(BATCH_TEXTURES);
    const quads = nodes.getNode("BatchHandlerQuad");
    for (let n = 1; n <= BATCH_TEXTURES; n++) {
      quads.finalizeTextureCount(n);
      quads.programManager.getCurrentProgramSuite();
    }
  }

  // Cartes chargées et table dessinée : la partie peut commencer (session.js).
  let markReady;
  const ready = new Promise((resolve) => (markReady = resolve));

  const frameMs = () => Math.min(game.loop.rawDelta, FRAME_MAX);

  class TableScene extends Phaser.Scene {
    preload() {
      for (const id of CARD_IDS)
        this.load.image(id, `/assets/images/coinche/cards/${id}.webp`);
      this.load.svg("back", "/assets/images/coinche/cards/back.svg", {
        width: CARD_PX.w,
        height: CARD_PX.h,
      });
    }
    create() {
      scene = this;
      // Phaser fait avancer ses tweens avec Date.now() (ms entières, à l'instant
      // où le code tourne) : à 120 images/s les pas étaient inégaux et tout
      // tremblait. Ici, le temps exact de l'image affichée.
      this.tweens.getDelta = frameMs;
      bakeTextures(this);
      this.cameras.main.setOrigin(0, 0).setZoom(dpr);
      this.input.dragDistanceThreshold = DRAG_MIN;
      // Toucher le tapis (hors des cartes) repose la carte soulevée.
      this.input.on("pointerup", (pointer, over) => {
        if (touchSel && !over.length) {
          touchSel = null;
          placeHand(false);
        }
      });
      ring = this.add.graphics().setDepth(7);
      relayout();
      warmUp();
      if (queued) apply(queued);
      queued = null;
      markReady();
    }
    update() {
      motion.step(frameMs());
      drawRing();
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    ...fastClock({ powerPreference: "high-performance" }),
    parent,
    transparent: true,
    banner: false,
    audio: { noAudio: true },
    width: (parent.clientWidth || 800) * dpr,
    height: (parent.clientHeight || 500) * dpr,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
    render: {
      // Phaser limite les téléphones à une texture par lot : ici, une carte =
      // une texture, et chaque image coûtait deux fois plus cher.
      autoMobileTextures: false,
      mipmapFilter: "LINEAR_MIPMAP_LINEAR",
      powerPreference: "high-performance",
    },
    scene: TableScene,
  });
  // La page ne reçoit les gestes qu'à son rythme (60/s sur Chrome Android) ;
  // pointerrawupdate suit celui du doigt : la carte glissée colle à lui.
  parent.addEventListener("pointerrawupdate", (e) => {
    if (e.pointerType !== "touch" || !e.isPrimary || e.target !== game.canvas) return;
    for (const { box, drag } of hand.values()) {
      if (!drag) continue;
      const r = game.canvas.getBoundingClientRect();
      drag.raw = true;
      box.setPosition(e.clientX - r.left + drag.dx, e.clientY - r.top + drag.dy);
    }
  });
  const resizer = new ResizeObserver(() => relayout());
  resizer.observe(parent);

  return {
    ready,
    update(next) {
      // Pas encore chargée : on garde le dernier état, affiché sans animer.
      if (scene) apply(next);
      else queued = next;
    },
    focusCard(id) {
      focusId = id;
      if (scene && G) placeHand(false);
    },
    // Émoticône rapide d’un siège : bulle de provocation au-dessus de son
    // avatar, qui surgit en rebondissant, se secoue, puis s’envole.
    showEmote(seat, emote) {
      if (!scene || !L) return;
      const { x, y } = L.seat[posOf(seat)];
      const r = L.r;
      const [face, taunt] = emoteParts(emote);
      const w = Math.max(face.displayWidth, taunt.displayWidth) + 20;
      const h = face.displayHeight + taunt.displayHeight + 8;
      const bg = scene.add.graphics();
      bg.fillStyle(0xb43c2e, 1).lineStyle(3, COLORS.gold, 1);
      bg.fillRoundedRect(-w / 2, -face.displayHeight - 4, w, h, 12).strokeRoundedRect(-w / 2, -face.displayHeight - 4, w, h, 12);
      // Sous l’avatar pour les sièges du haut ; au-dessus sinon, pointe vers lui.
      const below = y < L.cy;
      const foot = h - face.displayHeight - 5;
      if (!below) bg.fillTriangle(-8, foot, 8, foot, 0, foot + 12);
      const bx = Phaser.Math.Clamp(x, w / 2 + 8, parent.clientWidth - w / 2 - 8);
      const by = below ? y + r + face.displayHeight + 10 : y - r - taunt.displayHeight - 16;
      const box = scene.add
        .container(bx, by, [bg, face, taunt])
        .setDepth(85)
        .setScale(0)
        .setAngle(Phaser.Math.Between(-10, 10));
      scene.tweens.chain({
        targets: box,
        tweens: [
          { scale: 1, duration: dur(260), ease: "Back.easeOut" },
          { angle: box.angle > 0 ? -6 : 6, duration: dur(70), yoyo: true, repeat: 3, ease: "Sine.easeInOut" },
          { y: box.y - r, alpha: 0, delay: 1100, duration: dur(450), ease: "Sine.easeInOut" },
        ],
        onComplete: () => box.destroy(),
      });
    },
    // Message d'un siège : bulle de BD près de son avatar (placée comme
    // l'émoticône), restée le temps de la lire puis effacée. Texte Phaser :
    // jamais interprété comme du HTML.
    showChat(seat, text) {
      if (!scene || !L) return;
      const { x, y } = L.seat[posOf(seat)];
      const r = L.r;
      const label = txt(0, 0, text, {
        fontSize: "15px",
        fontStyle: "700",
        color: COLORS.ink,
        wordWrap: { width: Math.min(240, parent.clientWidth * 0.55), useAdvancedWrap: true },
      }).setOrigin(0.5, 0.5);
      const w = label.width + 22;
      const h = label.height + 14;
      const bg = scene.add.graphics();
      bg.fillStyle(0xfff8e8, 1).lineStyle(2, COLORS.gold, 1);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12).strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
      const below = y < L.cy;
      if (below) bg.fillTriangle(-7, -h / 2 + 1, 7, -h / 2 + 1, 0, -h / 2 - 10);
      else bg.fillTriangle(-7, h / 2 - 1, 7, h / 2 - 1, 0, h / 2 + 10);
      const bx = Phaser.Math.Clamp(x, w / 2 + 8, parent.clientWidth - w / 2 - 8);
      const by = below ? y + r + h / 2 + 14 : y - r - h / 2 - 14;
      const box = scene.add.container(bx, by, [bg, label]).setDepth(86).setScale(0.6).setAlpha(0);
      scene.tweens.chain({
        targets: box,
        tweens: [
          { scale: 1, alpha: 1, duration: dur(180), ease: "Back.easeOut" },
          // Le temps de lire : ~60 ms par caractère, entre 2,5 et 7 s.
          { alpha: 0, delay: Phaser.Math.Clamp(text.length * 60, 2500, 7000), duration: dur(300) },
        ],
        onComplete: () => box.destroy(),
      });
    },
    destroy() {
      resizer.disconnect();
      game.destroy(true);
      felt.remove();
      scene = null;
    },
  };
}
