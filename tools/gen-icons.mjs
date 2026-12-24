// Icônes du site et de l'appli Android, et image d'aperçu des liens (Open
// Graph), générées depuis l'emblème original (Logos/) par un navigateur
// Playwright. L'emblème reste entier, sans recadrage ni recoloration
// (DIRECTION_ARTISTIQUE.md) : il est posé sur le violet de son contour.
//   node tools/gen-icons.mjs
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(import.meta.dirname, "..");
const IMG = path.join(ROOT, "site/assets/images");
const RES = path.join(ROOT, "android/src/main/res");
const b64 = (f) => fs.readFileSync(path.join(ROOT, f)).toString("base64");
const LOGO = `data:image/png;base64,${b64("Logos/0.logo_scepi_revisité_qualitatif.png")}`;
const FONT = `data:font/woff2;base64,${b64("site/assets/fonts/anybody-latin.woff2")}`;
const BG = "#24123f";

const page = (body, css = "") => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Anybody; font-weight: 400 900; font-stretch: 50% 150%; src: url(${FONT}) format("woff2"); }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }
body { display: grid; place-items: center; background: transparent; }
${css}</style>${body}`;

// Carré plein (site, Google) ou arrondi (appli) ; logo = part de la largeur.
const icon = ({ radius = 0, logo = 0.82, bg = BG }) =>
  page(
    `<div class="tile"><img src="${LOGO}"></div>`,
    `.tile { width: 100%; height: 100%; display: grid; place-items: center;
       background: ${bg}; border-radius: ${radius}%; }
     img { width: ${logo * 100}%; }`,
  );

const og = page(
  `<div class="og">
    <h1>SCEP<br>Invaders</h1>
    <div class="bas"><p>L’asso de jeux<br>de l’ESCP</p><img src="${LOGO}"></div>
  </div>`,
  `.og { position: relative; width: 100%; height: 100%; padding: 44px 48px; box-sizing: border-box; color: #24123f;
     font-family: Anybody, sans-serif; font-weight: 900;
     background: linear-gradient(#f6c62c 15%, #f2bb2c 0 28%, #eeb02c 0 41%, #e59a2e 0 53%, #e08a2d 0 64%, #24123f 0); }
   h1 { margin: 0; font-size: 140px; font-weight: 900; font-stretch: 150%; line-height: 0.86; letter-spacing: -0.03em; text-transform: uppercase; }
   .bas p { position: absolute; left: 48px; bottom: 48px; margin: 0; color: #f6c62c; font-size: 60px; line-height: 1; }
   .bas img { position: absolute; right: 48px; bottom: 20px; height: 250px; }`,
);

// Aperçu de la page coinche (le lien qu'on s'envoie pour jouer) : éventail
// sur le tapis vert, accent vert réservé à la coinche.
const CARD = (id) => `data:image/webp;base64,${b64(`site/assets/images/coinche/cards/${id}.webp`)}`;
const ogCoinche = page(
  `<div class="og">
    <div class="felt"><div class="fan">${["JH", "9H", "AH", "10H", "KH"]
      .map((c, i) => `<img src="${CARD(c)}" style="transform: rotate(${(i - 2) * 13}deg)">`)
      .join("")}</div></div>
    <div class="copy">
      <h1>Coinche</h1>
      <p>En ligne, gratuite,<br>entre amis ou en solo</p>
    </div>
  </div>`,
  `.og { position: relative; width: 100%; height: 100%; overflow: hidden; background: #0f5a3e; color: #fff8e8;
     font-family: Anybody, sans-serif; }
   .copy { position: absolute; left: 48px; top: 36px; }
   h1 { margin: 0; font-size: 196px; font-weight: 900; font-stretch: 122%; line-height: 0.9; letter-spacing: -0.03em; }
   .copy p { margin: 16px 0 0; color: #f6c62c; font-size: 40px; font-weight: 800; line-height: 1.1; }
   .fan { position: absolute; left: 850px; bottom: -40px; }
   .fan img { position: absolute; left: -115px; bottom: 0; width: 230px; border-radius: 14px; transform-origin: 50% 150%; }`,
);

async function launch() {
  for (const channel of [undefined, "msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // navigateur absent : on essaie le suivant
    }
  }
  throw new Error("Aucun navigateur : npx playwright install chromium");
}

const browser = await launch();
async function shot(html, w, h, out, type = "png") {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(html);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForFunction(() => [...document.images].every((i) => i.complete));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await p.screenshot({ path: out, type, omitBackground: type === "png", ...(type === "jpeg" && { quality: 88 }) });
  await p.close();
  return out;
}

// Site : favicons (Google veut un multiple de 48 px) sur fond transparent,
// l'emblème seul ; l'icône iOS garde un fond (iOS mettrait du noir derrière).
const bare = icon({ bg: "transparent", logo: 0.96 });
for (const s of [16, 32, 48, 64, 96, 192]) await shot(bare, s, s, path.join(IMG, `favicon-${s}.png`));
await shot(bare, 512, 512, path.join(IMG, "icon-512.png"));
await shot(icon({}), 180, 180, path.join(IMG, "apple-touch-icon.png"));
await shot(og, 1200, 630, path.join(IMG, "og-scepi.jpg"), "jpeg");
await shot(ogCoinche, 1200, 630, path.join(IMG, "og-coinche.jpg"), "jpeg");
// Vignette carrée des résultats Google (il recadre au centre : le texte de
// l'aperçu large serait coupé), désignée par primaryImageOfPage.
await shot(icon({ logo: 0.78 }), 1200, 1200, path.join(IMG, "og-scepi-carre.jpg"), "jpeg");

// favicon.ico : 16, 32 et 48 px en PNG dans un conteneur ICO.
const pngs = [16, 32, 48].map((s) => fs.readFileSync(path.join(IMG, `favicon-${s}.png`)));
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(pngs.length, 4);
let offset = head.length;
pngs.forEach((png, i) => {
  const s = [16, 32, 48][i];
  const e = 6 + 16 * i;
  head[e] = s;
  head[e + 1] = s;
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(png.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += png.length;
});
const ico = Buffer.concat([head, ...pngs]);
fs.writeFileSync(path.join(IMG, "favicon.ico"), ico);
fs.writeFileSync(path.join(ROOT, "site/favicon.ico"), ico); // /favicon.ico, lu par Google

// Appli Android : icône classique arrondie par densité, et icône adaptative
// (Android 8+) : emblème dans la zone sûre (66 % du centre), fond uni.
const rounded = icon({ radius: 22, logo: 0.8 });
const DENSITY = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, s] of Object.entries(DENSITY)) {
  await shot(rounded, s, s, path.join(RES, `mipmap-${d}`, "ic_launcher.png"));
  await shot(icon({ bg: "transparent", logo: 0.6 }), s * 2.25, s * 2.25, path.join(RES, `mipmap-${d}`, "ic_launcher_foreground.png"));
}
await browser.close();
console.log("icônes et aperçu générés");
