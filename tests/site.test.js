// Pages du site : liens internes, ancres, jumelles FR/EN et scripts non
// compilés lisibles par de vieux navigateurs. Node seul, sans navigateur.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const SITE = path.resolve("site");
const GENERATED = ["/src/", "/api/"]; // copie de src/echecs (npm run build) ; réponses du Worker
const files = fs.readdirSync(SITE, { recursive: true }).map((f) => "/" + f.replace(/\\/g, "/"));
const pages = files.filter((f) => f.endsWith(".html") && !f.startsWith("/src/"));
const known = new Set(files); // casse exacte : Windows l'ignore, Cloudflare non
const html = new Map(pages.map((p) => [p, fs.readFileSync(SITE + p, "utf8")]));
const errors = [];

for (const [page, text] of html) {
  for (const [, , raw] of text.matchAll(/\s(href|src|poster)="([^"]*)"/g)) {
    if (!raw || /^(mailto:|tel:|data:|https?:(?!\/\/www\.scepinvaders\.com))/.test(raw)) continue;
    const url = new URL(raw, "https://www.scepinvaders.com" + page);
    let target = decodeURIComponent(url.pathname);
    if (GENERATED.some((g) => target.startsWith(g))) continue;
    if (target.endsWith("/")) target += "index.html";
    if (!known.has(target)) errors.push(`${page} : lien cassé ${raw}`);
    else if (url.hash.length > 1 && html.has(target) && !html.get(target).includes(`id="${url.hash.slice(1)}"`))
      errors.push(`${page} : ancre absente ${raw}`);
  }
  const ids = [...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) errors.push(`${page} : id en double ${twice}`);
  // nouveau.html (publier une actu) n'existe qu'en français.
  const twin = page.startsWith("/en/") ? page.slice(3) : "/en" + page;
  if (page !== "/actus/nouveau.html" && !html.has(twin)) errors.push(`${page} : jumelle absente ${twin}`);
}

for (const [, loc] of fs.readFileSync(SITE + "/sitemap.xml", "utf8").matchAll(/<loc>https:\/\/www\.scepinvaders\.com([^<]*)<\/loc>/g))
  if (!html.has(loc + "index.html")) errors.push(`sitemap.xml : page absente ${loc}`);

// Hors ligne : cache.addAll échoue en bloc si un seul fichier manque.
const liste = fs.readFileSync(SITE + "/sw.js", "utf8").match(/const FICHIERS = \[([\s\S]*?)\];/)[1];
for (const [, f] of liste.matchAll(/"([^"]+)"/g))
  if (!known.has(f.endsWith("/") ? f + "index.html" : f)) errors.push(`sw.js : fichier absent ${f}`);

// La politique de sécurité (_headers) refuse tout script écrit dans la page.
for (const [page, text] of html)
  if (/<script(?![^>]*(?:\ssrc=|ld\+json))[^>]*>|<[^>]+\son[a-z]+="/.test(text)) errors.push(`${page} : script en ligne`);

// Pages entières refusées par les WebView d'avant Chrome 80 si « ?. » ou « ?? »
// s'y trouve ; les autres API n'existent pas sur les téléphones anciens.
const INTERDITS = [/\?\.(?!\d)/, /\?\?/, /\.at\(/, /structuredClone/, /\.replaceAll\(/, /Object\.hasOwn\b/, /\.roundRect\(/, /\.findLast/];
for (const f of files.filter((f) => /^\/assets\/js\/[^/]+\.js$/.test(f) || f === "/assets/js/echecs/echecs.js")) {
  const code = fs.readFileSync(SITE + f, "utf8").replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, "");
  for (const re of INTERDITS) if (re.test(code)) errors.push(`${f} : ${re} absent des vieux téléphones`);
}

assert.deepEqual(errors, []);
console.log(`site.test.js : ${pages.length} pages, liens et scripts OK`);
