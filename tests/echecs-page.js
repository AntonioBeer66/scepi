// Échecs et actus dans un vrai navigateur (Playwright), comme coinche-e2e.js.
//   node tests/echecs-page.js
// ECHECS_JS=<fichier> : essaie une autre version d'echecs.js (comparaison).
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve("site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".wasm": "application/wasm" };
// Image volontairement fausse : le 404 est attendu.
const ARTICLE = { id: "x\"><img src=x onerror=boum()>", title: "<img src=x onerror=boum()>", summary: "<script>boum()</script>", body: "Un <b>gras</b>\nsuite\n\nDeux", image: "/assets/images/favicon-48.png\" onerror=\"boum()", gallery: ["/assets/images/favicon-48.png"], date: "2026-12-01T10:00:00Z" };
let api = 200, vide = false;
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://x");
  if (pathname.startsWith("/api/articles")) {
    if (vide) return res.writeHead(pathname === "/api/articles" ? 200 : 404, { "content-type": "application/json" }).end("[]");
    res.writeHead(api, { "content-type": "application/json" });
    return res.end(JSON.stringify(pathname === "/api/articles" ? [ARTICLE] : ARTICLE));
  }
  if (pathname.startsWith("/api/")) return res.writeHead(503).end();
  // Copie faite par npm run build : la source suffit ici.
  let file = pathname.startsWith("/src/echecs/") ? path.resolve("." + pathname) : path.join(ROOT, decodeURIComponent(pathname));
  if (pathname.endsWith("/echecs.js") && process.env.ECHECS_JS) file = process.env.ECHECS_JS;
  if (file.startsWith(ROOT) && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
});
await new Promise((r) => server.listen(Number(process.env.PORT) || 0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;
// Chromium de Playwright, sinon Edge ou Chrome du poste (comme coinche-e2e.js).
const browser = await chromium.launch().catch(() => chromium.launch({ channel: "msedge" })).catch(() => chromium.launch({ channel: "chrome" }));
const failures = [];

// Moteur factice : répond `delay` ms après « go » ou dès « stop », sans
// candidat (le bot joue alors un coup légal au hasard) ; prêt après `ready` ms.
const fakeEngine = (delay, ready) => `let t;const end=()=>{if(t){clearTimeout(t);t=0;postMessage("bestmove 0000")}};
onmessage=({data})=>{if(data==="uci")postMessage("uciok");if(data==="isready")setTimeout(()=>postMessage("readyok"),${ready});
if(data==="stop")end();if(data.startsWith("go"))t=setTimeout(end,${delay})}`;

async function check(name, { fen, delay = 150, ready = 0, engine = "fake", model = 0, color = "w", start = true, url = "/jeux/echecs/", allowed = /^$/ }, run) {
  const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 1280, height: 1000 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  try {
    if (engine === "fake") await page.route("**/stockfish.js", (r) => r.fulfill({ contentType: "text/javascript", body: fakeEngine(delay, ready) }));
    if (model) await page.route("**/*-model.json", async (r) => { await new Promise((f) => setTimeout(f, model)); await r.continue().catch(() => {}); });
    if (fen) await page.route("**/chess.min.js", async (r) => {
      const body = fs.readFileSync(path.join(ROOT, "assets/js/echecs/chess.min.js"), "utf8");
      await r.fulfill({ contentType: "text/javascript", body: `${body}\n;{const C=Chess;Chess=function(f){return new C(f||${JSON.stringify(fen)})}}` });
    });
    await page.goto(base + url);
    if (start) {
      await page.waitForFunction(() => document.querySelector("#chess-top-rating").textContent !== "(1500)" || document.querySelector(".chess-bot-portrait-label strong"));
      if (!model) await page.waitForLoadState("networkidle");
      if (color === "b") await page.click('.chess-color-mode[data-color="b"]');
      await page.click("#chess-start");
      await page.waitForTimeout(700); // défilement doux
    }
    await run(page);
    assert.deepEqual(errors.filter((e) => !allowed.test(e)), [], "erreurs de console");
    console.log("ok   ", name);
  } catch (e) {
    failures.push(name);
    console.log("ÉCHEC", name, "—", String(e.message).split("\n").filter(Boolean).slice(0, 6).join(" | "));
  }
  await page.close();
}

const at = async (page, square) => {
  const box = await page.locator(`.chess-square[data-square="${square}"]`).boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const tap = async (page, square) => page.mouse.click(...(await at(page, square)));
const click = async (page, from, to) => { await tap(page, from); await tap(page, to); };
const drag = async (page, from, to) => {
  await page.mouse.move(...(await at(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, to)), { steps: 5 });
  await page.mouse.up();
};
const piece = (page, square) => page.evaluate((s) => {
  const img = document.querySelector(`.chess-piece[data-square="${s}"] img`);
  return img ? img.src.match(/(\w+)\.svg/)[1] : null;
}, square);
const moves = (page) => page.locator(".chess-move-button").allTextContents();
const plies = (page, n, timeout = 12000) => page.waitForFunction((k) => document.querySelectorAll(".chess-move-button").length >= k, n, { timeout });
const modal = (page) => page.locator("#chess-game-end-modal.is-visible");

for (const lang of ["", "/en"])
  await check(`partie complète, vrai Stockfish ${lang || "/fr"}`, { engine: "vrai", url: `${lang}/jeux/echecs/` }, async (page) => {
    // Le premier coup légal d'une liste : le bot joue ce qu'il veut en face.
    let n = 0;
    for (const how of [click, drag, click, drag, click, drag]) {
      const legal = await page.evaluate((san) => { const g = new Chess(); san.forEach((m) => g.move(m)); return g.moves({ verbose: true }).filter((m) => !m.promotion).map((m) => [m.from, m.to]); }, await moves(page));
      await how(page, ...legal[Math.floor(legal.length / 2)]);
      n += 2;
      await plies(page, n);
      await page.waitForTimeout(450);
    }
    await page.click("#chess-previous");
    await page.click("#chess-first");
    assert.equal(await piece(page, "e2"), "wP");
    await page.click("#chess-last");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    assert.equal((await moves(page)).length, 12);
    await page.click("#chess-give-up");
    await modal(page).waitFor();
    await page.click('[data-end-action="revenge"]');
    assert.equal((await moves(page)).length, 0);
    await click(page, "e2", "e4");
    await plies(page, 2);
  });

await check("coup anticipé, au clic et glissé", { delay: 900 }, async (page) => {
  await click(page, "e2", "e4");
  await click(page, "g1", "f3");
  await drag(page, "b1", "c3");
  await plies(page, 6);
  assert.deepEqual((await moves(page)).filter((_, i) => i % 2 === 0), ["e4", "Nf3", "Nc3"]);
});

await check("les noirs : le bot ouvre, un seul coup", { color: "b" }, async (page) => {
  await plies(page, 1);
  await page.waitForTimeout(700);
  assert.equal((await moves(page)).length, 1);
  await drag(page, "e7", "e5");
  await plies(page, 3);
});

for (const [type, how] of [["n", click], ["q", drag]])
  await check(`promotion en ${type}`, { fen: "7k/P7/8/8/8/8/8/K7 w - - 0 1" }, async (page) => {
    await how(page, "a7", "a8");
    await page.click(`[data-promotion="${type}"]`);
    await plies(page, 1);
    assert.equal(await piece(page, "a8"), "w" + type.toUpperCase());
  });

await check("pas de choix de promotion pour un coup illégal", {}, async (page) => {
  await click(page, "e2", "d8");
  assert.equal(await page.locator(".chess-promotion-chooser").count(), 0);
});

await check("un clic illégal dans l'historique ne coupe pas la suite", {}, async (page) => {
  await click(page, "e2", "e4");
  await plies(page, 2);
  await page.click("#chess-first");
  await click(page, "d2", "d6");
  await page.click("#chess-last");
  assert.equal(await piece(page, "e4"), "wP");
});

await check("aller-retour dans l'historique avant le coup du bot", {}, async (page) => {
  await click(page, "e2", "e4");
  await page.evaluate(() => { document.querySelector("#chess-previous").click(); document.querySelector("#chess-next").click(); });
  await plies(page, 2, 3000);
});

await check("abandon pendant la réflexion : le bot ne joue plus", { delay: 3000 }, async (page) => {
  await click(page, "e2", "e4");
  await page.waitForTimeout(400);
  await page.click("#chess-give-up");
  await modal(page).waitFor();
  assert.equal((await moves(page)).length, 1);
});

await check("revanche avant que le moteur soit prêt : pas de coup périmé", { ready: 4000 }, async (page) => {
  await click(page, "e2", "e4");
  await page.waitForTimeout(400);
  await page.click("#chess-give-up");
  await modal(page).waitFor();
  await page.click('[data-end-action="revenge"]');
  await page.waitForTimeout(3500);
  assert.equal((await moves(page)).length, 0);
  await click(page, "d2", "d4");
  await plies(page, 2, 3000);
});

await check("coup anticipé oublié à la revanche", { delay: 1500 }, async (page) => {
  await click(page, "e2", "e4");
  await page.waitForTimeout(300);
  await click(page, "d2", "d4");
  await page.click("#chess-give-up");
  await modal(page).waitFor();
  await page.click('[data-end-action="revenge"]');
  await page.waitForTimeout(400);
  assert.equal((await moves(page)).length, 0);
});

await check("nouvelle partie juste après l'abandon : pas de fenêtre de fin", {}, async (page) => {
  await page.evaluate(() => { document.querySelector("#chess-give-up").click(); document.querySelector("#chess-reset").click(); });
  await page.waitForTimeout(800);
  assert.equal(await modal(page).count(), 0);
});

await check("modèle du bot lent, avec les noirs : le bot joue", { model: 4000, color: "b" }, async (page) => {
  await page.waitForTimeout(4500);
  assert.equal((await moves(page)).length, 1);
});

await check("modèle du bot lent : la partie commencée n'est pas effacée", { model: 4000 }, async (page) => {
  await click(page, "e2", "e4");
  await page.waitForTimeout(4500);
  assert.equal((await moves(page))[0], "e4");
});

await check("mat : gagnant gardé en parcourant les coups, Échap ferme", { fen: "7k/8/6K1/8/8/8/8/1R6 w - - 0 1" }, async (page) => {
  await click(page, "b1", "b8");
  await modal(page).waitFor();
  assert.equal(await page.textContent(".chess-game-end-winner"), "Tu as gagné");
  await page.keyboard.press("Escape");
  assert.equal(await modal(page).count(), 0);
  await page.click("#chess-previous");
  await page.click(".chess-toggle-end");
  assert.equal(await page.textContent(".chess-game-end-winner"), "Tu as gagné");
});

await check("au clavier : la case garde le focus, la pièce est nommée", {}, async (page) => {
  await page.focus('[data-square="e2"]');
  assert.equal(await page.getAttribute('[data-square="e2"]', "aria-label"), "e2 pion blanc");
  await page.keyboard.press("Enter");
  await page.focus('[data-square="e4"]');
  await page.keyboard.press("Enter");
  await plies(page, 2);
  assert.equal(await page.evaluate(() => document.activeElement.dataset.square), "e4");
});

await check("actus : contenu échappé", { start: false, url: "/actus/index.html", allowed: /status of 404/ }, async (page) => {
  await page.locator(".actus-card h2").waitFor();
  assert.equal(await page.textContent(".actus-card h2"), ARTICLE.title);
  assert.equal(await page.locator(".actus-card img").count(), 1);
  assert.equal(await page.locator(".actus-card img").getAttribute("onerror"), null);
});
await check("actus : article échappé", { start: false, url: "/actus/article.html?id=a", allowed: /status of 404/ }, async (page) => {
  await page.locator("#article-content h1").waitFor();
  assert.equal(await page.textContent("#article-content h1"), ARTICLE.title);
  assert.equal(await page.locator(".article-body b, #article-content script, #article-content [onerror]").count(), 0);
  assert.equal(await page.locator(".article-body p").count(), 2);
  for (const lien of [".lang-switch", ".footer-lang"]) assert.equal(await page.getAttribute(lien, "href").then((h) => new URL(h, base).search), "?id=a");
  assert.equal(await page.locator('a[href*="nouveau.html"]').count(), 1);
});
await check("actus : formulaire prérempli", { start: false, url: "/actus/nouveau.html?id=a" }, async (page) => {
  await page.waitForFunction(() => document.querySelector("#actus-form").elements.body.value);
  assert.equal(await page.inputValue('[name="title"]'), ARTICLE.title);
});
vide = true;
await check("actus : l'accueil ne se modifie pas", { start: false, url: "/actus/article.html" }, async (page) => {
  await page.locator("#article-content h1").waitFor();
  assert.equal(await page.locator('a[href*="nouveau.html"]').count(), 0);
});
await check("actus : modifier un article inconnu", { start: false, url: "/actus/nouveau.html?id=zz", allowed: /status of 404/ }, async (page) => {
  await page.locator(".actus-empty").waitFor();
  assert.equal(await page.locator("#actus-form").count(), 0);
});
vide = false;
api = 500;
await check("actus : modifier, serveur en panne", { start: false, url: "/actus/nouveau.html?id=a", allowed: /status of 500/ }, async (page) => {
  await page.locator(".actus-empty").waitFor();
  assert.equal(await page.locator("#actus-form").count(), 0);
});
for (const id of ["a", "welcome"])
  await check(`actus : serveur en panne (${id})`, { start: false, url: `/actus/article.html?id=${id}`, allowed: /status of 500/ }, async (page) => {
    await page.locator(".actus-empty").waitFor();
  });

await browser.close();
server.close();
assert.deepEqual(failures, []);
console.log("echecs-page.js : OK");
