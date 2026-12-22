// Serveur de coinche en ligne : un Durable Object Cloudflare (une seule
// instance, « salon ») garde toutes les tables, sert l'API du lobby et les
// WebSocket des parties. La logique est dans src/online/tables.js, commune à
// tous les jeux ; ce qui est propre à la coinche, dans sa fiche (FICHE).
// Les WebSocket sont « hibernables » : l'objet peut s'endormir entre deux
// messages sans couper les joueurs ; les parties sont donc enregistrées
// dans son stockage (une clé par partie) et rechargées au réveil.
//
// API (sous /api, derrière le mot de passe du site) :
//   GET  /api/tables?code=             salons + la table privée de ce code (lance l'entretien)
//   POST /api/tables                   nouveau salon temporaire ; { code } : table privée
//   POST /api/tables/:id/join          { playerID, playerName } → { playerCredentials }
//   POST /api/tables/:id/leave         { playerID, credentials }
//   GET  /api/tables/:id/ws            WebSocket de la partie
//   GET  /api/historique.csv           parties terminées de la semaine
// WebSocket : le client envoie d'abord { type: "hello", playerID?,
// credentials? } (sans playerID : spectateur), puis { type: "move", name,
// args } ; il reçoit { type: "state", G, stateID, players } à chaque
// changement, G filtré pour ce qu'il a le droit de voir. Émoticônes :
// { type: "emote", emote } → { type: "emote", seat, emote } à toute la table ;
// messages : { type: "chat", text } → { type: "chat", seat, name, text }
// (cleanChat) ; un spectateur peut écrire s'il a donné son pseudo (hello.name,
// unique à la table : sinon fermée en 4409). { type: "watchers", names } :
// spectateurs, à chaque arrivée ou départ. L'hôte écrit « /ban pseudo »,
// « /deban pseudo » ou « /kick pseudo » (connexions fermées en 4403) ; un
// joueur qui a laissé passer son tour (G.absent) peut être expulsé par
// n'importe quel joueur assis ;
// messages système : { type: "chat", seat: null, name: null }.
// Spectateur : { type: "peek", seat } (null : aucune) choisit la main montrée.
// Délais : le serveur les tient seul, avec une alarme pour tout le salon ;
// elle joue l'action par défaut des tables dont la fenêtre est échue.
import { DurableObject } from "cloudflare:workers";
import {
  CHAT_GAP_MS,
  cleanChat,
  cleanName,
  createTables,
  EMOTES,
  historyCSV,
  historyRow,
  sameName,
  weekOf,
} from "../src/online/tables.js";
import { coinche as FICHE } from "../src/coinche/fiche.js";

const MAX_MESSAGE = 8 * 1024; // un coup tient en quelques centaines d'octets
// Anti-spam : le client attend CHAT_GAP_MS (et 1 s entre deux émoticônes) ;
// le serveur laisse 20 % de marge, sinon un premier message retardé par le
// réseau fait refuser le suivant, envoyé pile à l'heure.
const SLACK = 0.8;
const KEY = (id) => `m:${id}`;
const HISTORY = "historique"; // { week, rows } : la semaine en cours seulement
const ARTICLE_PREFIX = "article:";
// Une valeur du stockage d'un Durable Object (SQLite) tient en 2 Mo : un
// article, photos comprises (réduites par actus.js), doit rester en dessous.
const MAX_ARTICLE = 1900 * 1024;

// Comparaison à temps constant (empreintes de même longueur). Le client
// envoie le mot de passe encodé (encodeURIComponent : accents admis en en-tête).
async function articlesPasswordOk(expected, given) {
  if (!expected || !given) return false;
  const hash = async (s) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return crypto.subtle.timingSafeEqual(await hash(encodeURIComponent(expected)), await hash(given));
}

// Qui ouvre une table : empreinte de son adresse IP (jamais l'adresse
// elle-même), pour le plafond par personne (MAX_PER_OWNER).
async function ownerOf(request) {
  const ip = request.headers.get("cf-connecting-ip") || "local";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`scepi:${ip}`));
  return [...new Uint8Array(hash).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Mot de passe des actus : après MAX_FAILS erreurs, l'adresse attend
// FAIL_WINDOW_MS. Gardé en mémoire seulement (remis à zéro au réveil du
// salon) : assez pour rendre l'essai en masse inutile.
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export class Tables extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.tables = createTables(FICHE);
    this.fails = new Map(); // adresse → { n, since } : mots de passe des actus refusés
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.list({ prefix: "m:" });
      this.tables.load([...saved.values()]);
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }

  // Sièges connectés : WebSocket authentifiées de la partie.
  connected(id, seat) {
    return this.ctx
      .getWebSockets(id)
      .some((ws) => ws.deserializeAttachment()?.seat === seat);
  }

  // Places d'une partie, pour ses clients (même forme que dans la liste).
  players(id) {
    const live = new Set(
      this.ctx.getWebSockets(id).map((ws) => ws.deserializeAttachment()?.seat),
    );
    return this.tables.get(id).players.map((p, s) => ({
      id: s,
      name: p.name,
      isConnected: live.has(s),
    }));
  }

  // Spectateurs connectés qui ont donné un pseudo.
  watchers(id) {
    return this.ctx
      .getWebSockets(id)
      .map((ws) => ws.deserializeAttachment())
      .filter((a) => a?.ready && a.seat == null && a.name)
      .map((a) => a.name);
  }

  // Pseudo déjà pris à cette table, par un joueur assis ou un spectateur.
  nameTaken(id, name) {
    const names = [...this.tables.get(id).players.map((p) => p.name), ...this.watchers(id)];
    return names.some((n) => sameName(n, name));
  }

  // À toute la table (messages, liste des spectateurs) : rien n'est enregistré.
  // Connexions qui n'ont pas dit bonjour : rien (comme send).
  relay(id, msg) {
    const out = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets(id)) {
      if (!ws.deserializeAttachment()?.ready) continue;
      try {
        ws.send(out);
      } catch {
        // fermée entre-temps
      }
    }
  }

  save(id) {
    const m = this.tables.get(id);
    return m ? this.ctx.storage.put(KEY(id), m) : this.ctx.storage.delete(KEY(id));
  }

  // players : calculé une fois par diffusion, pas une fois par client.
  send(ws, id, players = this.players(id)) {
    const att = ws.deserializeAttachment();
    if (!att?.ready) return;
    try {
      ws.send(JSON.stringify({ type: "state", ...this.tables.view(id, att.seat, att.peek), players }));
    } catch {
      // WebSocket déjà fermée : le nettoyage suivra
    }
  }

  broadcast(id) {
    if (!this.tables.get(id)) return;
    const players = this.players(id);
    for (const ws of this.ctx.getWebSockets(id)) this.send(ws, id, players);
  }

  async maintain() {
    const { removed, created } = this.tables.maintain((id, s) => this.connected(id, s));
    for (const id of removed) {
      await this.save(id);
      for (const ws of this.ctx.getWebSockets(id)) ws.close(4404, "Table fermée");
    }
    for (const m of created) await this.save(m.id);
    await this.schedule();
  }

  // Alarme jamais plus tard que la prochaine échéance, mais avancée
  // seulement : une échéance repoussée (coup joué à temps) ne la déplace pas,
  // elle sonne pour rien et se recale (voir alarm). Chaque réglage compte
  // comme une écriture : bien moins ainsi qu'un réglage par coup.
  async schedule() {
    const at = this.tables.nextDeadline();
    if (at == null || (this.alarmAt != null && this.alarmAt <= at)) return;
    this.alarmAt = at;
    await this.ctx.storage.setAlarm(at);
  }

  async alarm() {
    this.alarmAt = null; // l'alarme qui sonne n'est plus programmée
    const was = new Map(this.tables.all().map((m) => [m.id, m.G.absent])); // expire() remplace G
    for (const id of this.tables.expire()) {
      await this.save(id);
      const m = this.tables.get(id);
      if (FICHE.finished(m.G)) await this.record(id);
      this.broadcast(id);
      // Un joueur vient de laisser passer son tour : la table le sait.
      m.G.absent?.forEach((gone, s) => {
        const name = m.players[s].name;
        if (gone && name && !was.get(id)?.[s])
          this.relay(id, { type: "chat", seat: null, name: null, text: `${name} n'a pas joué : tout le monde peut l'expulser avec /kick ${name}.` });
      });
    }
    await this.maintain(); // reprogramme l'alarme
  }

  // Ligne d'historique d'une partie qui vient de se terminer ; la semaine
  // précédente est oubliée à la première partie de la nouvelle.
  async record(id) {
    const t = Date.now();
    const saved = await this.ctx.storage.get(HISTORY);
    const rows = saved?.week === weekOf(t) ? saved.rows : [];
    rows.push(historyRow(FICHE, this.tables.get(id), t));
    await this.ctx.storage.put(HISTORY, { week: weekOf(t), rows });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean); // api, tables, id, action
    if (parts[0] === "api" && parts[1] === "articles") {
      const articleId = parts[2];
      if (request.method === "GET") {
        if (articleId) {
          const article = await this.ctx.storage.get(`${ARTICLE_PREFIX}${articleId}`);
          return article ? json(article) : json({ error: "ARTICLE_INTROUVABLE" }, 404);
        }
        const saved = await this.ctx.storage.list({ prefix: ARTICLE_PREFIX });
        // Liste : de quoi faire les cartes ; texte et photos via /api/articles/:id.
        const articles = [...saved.values()]
          .map(({ id, title, summary, image, date }) => ({ id, title, summary, image, date }))
          .sort((a, b) => new Date(b.date) - new Date(a.date));
        return json(articles);
      }
      // Publier, modifier, supprimer : mot de passe des articles (secret
      // Cloudflare ARTICLES_PASSWORD, jamais dans le dépôt) ; sans secret, rien ne passe.
      const writes = request.method === "POST" || (articleId && (request.method === "PUT" || request.method === "DELETE"));
      if (writes) {
        const ip = request.headers.get("cf-connecting-ip") || "local";
        const now = Date.now();
        let f = this.fails.get(ip);
        if (f && now - f.since > FAIL_WINDOW_MS) f = null;
        if (f?.n >= MAX_FAILS) return json({ error: "TROP_D_ESSAIS" }, 429);
        // Compté avant la vérification : cent essais simultanés comptent pour cent.
        this.fails.set(ip, { n: (f?.n || 0) + 1, since: f?.since ?? now });
        if (!(await articlesPasswordOk(this.env.ARTICLES_PASSWORD, request.headers.get("x-articles-password")))) {
          return json({ error: "MOT_DE_PASSE_REFUSE" }, 403);
        }
        this.fails.delete(ip);
      }
      if (request.method === "DELETE" && articleId) {
        const key = `${ARTICLE_PREFIX}${articleId}`;
        if (!(await this.ctx.storage.get(key))) return json({ error: "ARTICLE_INTROUVABLE" }, 404);
        await this.ctx.storage.delete(key);
        return json({ ok: true });
      }
      if (request.method === "POST" || (request.method === "PUT" && articleId)) {
        // Taille lue sur le corps lui-même : content-length peut manquer.
        const raw = await request.text();
        if (raw.length > MAX_ARTICLE) return json({ error: "ARTICLE_TROP_VOLUMINEUX" }, 413);
        let body;
        try { body = JSON.parse(raw); } catch { return json({ error: "JSON_INVALIDE" }, 400); }
        if (!body?.title || !body?.summary || !body?.body || !body?.image) return json({ error: "CHAMPS_MANQUANTS" }, 400);
        const id = articleId || crypto.randomUUID();
        // Date illisible : celle du jour (sinon la liste des actus ne s'affiche plus).
        const date = Number.isNaN(Date.parse(body.date)) ? new Date().toISOString() : String(body.date);
        const article = { id, title: String(body.title).slice(0, 120), summary: String(body.summary).slice(0, 280), body: String(body.body), image: String(body.image), gallery: Array.isArray(body.gallery) ? body.gallery.map(String).slice(0, 20) : [], date };
        try {
          await this.ctx.storage.put(`${ARTICLE_PREFIX}${id}`, article);
        } catch {
          return json({ error: "ARTICLE_TROP_VOLUMINEUX" }, 413);
        }
        return json(article, request.method === "POST" ? 201 : 200);
      }
      return json({ error: "METHODE_REFUSEE" }, 405);
    }
    if (url.pathname === "/api/historique.csv" && request.method === "GET") {
      const saved = await this.ctx.storage.get(HISTORY);
      const rows = saved?.week === weekOf(Date.now()) ? saved.rows : [];
      return new Response(historyCSV(FICHE.historyHead, rows), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="historique-coinche.csv"',
          "cache-control": "no-store",
        },
      });
    }
    if (parts[0] !== "api" || parts[1] !== "tables") return json({ error: "INTROUVABLE" }, 404);
    const id = parts[2];
    const action = parts[3];

    if (!id) {
      if (request.method === "GET") {
        await this.maintain();
        return json(this.tables.list((m, s) => this.connected(m, s), url.searchParams.get("code")));
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => null);
        const code = body?.code;
        let m;
        if (code != null) {
          const r = this.tables.createPrivate(code, await ownerOf(request), body.regles ?? null);
          if (r.error && r.error !== "PLEIN") return json({ error: r.error }, r.error === "CODE_PRIS" ? 409 : 400);
          m = r.match;
        } else m = this.tables.create(await ownerOf(request));
        if (!m) return json({ error: "Trop de tables ouvertes" }, 429);
        await this.save(m.id);
        return json({ matchID: m.id });
      }
    }
    if (!this.tables.get(id)) return json({ error: "INCONNUE" }, 404);

    if (action === "ws") {
      if (request.headers.get("upgrade") !== "websocket")
        return json({ error: "WebSocket attendue" }, 426);
      const { 0: client, 1: server } = new WebSocketPair();
      this.ctx.acceptWebSocket(server, [id]);
      server.serializeAttachment({ id, seat: null, ready: false });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === "POST" && (action === "join" || action === "leave")) {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "INVALIDE" }, 400);
      }
      const seat = Number(body?.playerID);
      if (action === "join") {
        // Pseudo d'un spectateur en train de regarder : pris aussi.
        if (this.nameTaken(id, cleanName(body?.playerName)))
          return json({ error: "PSEUDO_PRIS" }, 409);
        const r = this.tables.join(id, seat, body?.playerName);
        if (r.error)
          return json({ error: r.error }, r.error === "OCCUPEE" || r.error === "PSEUDO_PRIS" ? 409 : 400);
        await this.save(id);
        this.broadcast(id);
        return json({ playerCredentials: r.credentials });
      }
      if (!this.tables.leave(id, seat, body?.credentials)) return json({ error: "REFUSE" }, 403);
      await this.save(id);
      // La place n'est plus à lui : ses connexions deviennent spectatrices.
      for (const ws of this.ctx.getWebSockets(id)) {
        const att = ws.deserializeAttachment();
        if (att?.seat === seat) ws.serializeAttachment({ ...att, seat: null });
      }
      this.broadcast(id);
      await this.maintain(); // dernier humain parti : la partie s'arrête
      return json({ ok: true });
    }
    return json({ error: "INTROUVABLE" }, 404);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return ws.close(1009, "Message trop long");
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const att = ws.deserializeAttachment();
    const { id } = att;
    if (!this.tables.get(id)) return ws.close(4404, "Table fermée");

    // Un seul bonjour par connexion : le refaire remettrait à zéro l'anti-spam
    // et changerait le pseudo d'un spectateur banni.
    if (msg?.type === "hello") {
      if (att.ready) return;
      const seat = msg.playerID == null ? null : Number(msg.playerID);
      // Mauvais identifiants : spectateur, rien de plus.
      const ok = seat != null && this.tables.auth(id, seat, msg.credentials);
      // Pseudo d'un spectateur (ses messages, la liste des spectateurs) :
      // refusé s'il est déjà pris à cette table.
      const name = ok ? null : cleanName(msg.name) || null;
      if (name && this.nameTaken(id, name)) return ws.close(4409, "Pseudo pris");
      ws.serializeAttachment({ id, seat: ok ? seat : null, name, ready: true });
      if (ok) this.broadcast(id); // les autres le voient connecté
      else this.send(ws, id);
      this.relay(id, { type: "watchers", names: this.watchers(id) });
      return;
    }
    // Spectateur : regarde la main d'un joueur (il peut en changer).
    if (msg?.type === "peek" && att.ready && att.seat == null) {
      // Un siège ou rien : l'attache d'une WebSocket tient en 2 Ko.
      ws.serializeAttachment({ ...att, peek: Number.isInteger(msg.seat) ? msg.seat : null });
      this.send(ws, id);
      return;
    }
    // Émoticône d'un joueur assis, ou message d'un joueur ou d'un spectateur
    // qui a donné un pseudo : relayé à toute la table, délais anti-spam
    // compris (rien n'est enregistré). Message système : seat et name null.
    const m = this.tables.get(id);
    const seated = att.ready && att.seat != null;
    const name = seated ? m.players[att.seat].name : att.ready ? att.name : null;
    const text = msg?.type === "chat" && name ? cleanChat(msg.text) : "";
    if (text || (seated && msg?.type === "emote" && EMOTES.has(msg.emote))) {
      const now = Date.now();
      const tell = (t) => ws.send(JSON.stringify({ type: "chat", seat: null, name: null, text: t }));
      // Anti-spam : une émoticône par seconde, un message toutes les CHAT_GAP_MS.
      if (text) {
        if (now - (att.lastChat || 0) < CHAT_GAP_MS * SLACK) return tell("Pas si vite : attends un peu avant d'écrire.");
        ws.serializeAttachment({ ...att, lastChat: now });
      } else {
        if (now - (att.lastEmote || 0) < 1000 * SLACK) return;
        ws.serializeAttachment({ ...att, lastEmote: now });
      }
      const bans = m.chatBans || [];
      // Banni : plus rien ne part, émoticônes et commandes comprises (un banni
      // devenu hôte ne se débannit pas). ponytail: banni par pseudo ; un
      // spectateur peut revenir sous un autre (bannir par empreinte d'IP, voir
      // ownerOf, si ça arrive).
      if (bans.some((b) => sameName(b, name))) return tell("Tu es banni du chat de cette table.");
      // « /ban pseudo », « /deban pseudo », « /kick pseudo » : l'hôte de la
      // partie (G.hote) seulement ; la liste des bannis est enregistrée avec
      // la table. Exception : tout joueur assis peut expulser un joueur
      // absent (G.absent : il a laissé passer son tour, voir engine.js).
      const command = text.match(/^\/(ban|deban|kick)\b\s*(.*)$/i);
      if (command) {
        const [, verb, target] = command;
        const byHost = seated && att.seat === m.G?.hote;
        const absent = m.G?.absent?.[m.players.findIndex((p) => sameName(p.name, target))];
        if (!byHost && !(seated && verb.toLowerCase() === "kick" && absent))
          return tell("Seul l'hôte de la table peut bannir, débannir ou expulser (tout joueur peut expulser quelqu'un qui n'a pas joué).");
        if (!target) return tell(`Écris /${verb.toLowerCase()} suivi du pseudo.`);
        // Expulsé : sa place est libérée (l'hôte la confie à l'ordinateur si
        // la partie est lancée, voir session.js) et ses connexions fermées ;
        // il revient au lobby. ponytail: rien ne l'empêche de se rasseoir,
        // /ban le fait taire mais ne l'écarte pas non plus.
        if (verb.toLowerCase() === "kick") {
          if (sameName(target, name)) return tell("Tu ne peux pas t'expulser toi-même.");
          const seat = m.players.findIndex((p) => sameName(p.name, target));
          if (seat < 0 && !this.watchers(id).some((w) => sameName(w, target)))
            return tell(`Personne ne s'appelle « ${target} » à cette table.`);
          if (seat >= 0) {
            this.tables.leave(id, seat, m.players[seat].credentials);
            await this.save(id);
          }
          for (const ws of this.ctx.getWebSockets(id)) {
            const a = ws.deserializeAttachment();
            if (!a?.ready || (seat >= 0 ? a.seat !== seat : a.seat != null || !sameName(a.name, target))) continue;
            ws.serializeAttachment({ ...a, seat: null, ready: false });
            ws.close(4403, "Expulsé");
          }
          this.broadcast(id);
          this.relay(id, { type: "watchers", names: this.watchers(id) });
          this.relay(id, { type: "chat", seat: null, name: null, text: `${target} est expulsé ${byHost ? "par l'hôte" : "pour absence"}.` });
          await this.maintain();
          return;
        }
        if (verb.toLowerCase() === "deban") {
          if (!bans.some((b) => sameName(b, target))) return tell(`« ${target} » n'est pas banni.`);
          m.chatBans = bans.filter((b) => !sameName(b, target));
          await this.save(id);
          return this.relay(id, { type: "chat", seat: null, name: null, text: `${target} peut de nouveau écrire.` });
        }
        if (sameName(target, name)) return tell("Tu ne peux pas te bannir toi-même.");
        if (!this.nameTaken(id, target)) return tell(`Personne ne s'appelle « ${target} » à cette table.`);
        if (!bans.some((b) => sameName(b, target))) {
          m.chatBans = [...bans, target];
          await this.save(id);
        }
        return this.relay(id, { type: "chat", seat: null, name: null, text: `${target} est banni du chat par l'hôte.` });
      }
      return this.relay(
        id,
        text ? { type: "chat", seat: att.seat, name, text } : { type: "emote", seat: att.seat, emote: msg.emote },
      );
    }
    if (msg?.type === "move" && att.ready && att.seat != null) {
      // Identifiants revérifiés : la place a pu être libérée entre-temps.
      if (!m.players[att.seat].credentials) return;
      // game.js ne voit pas les connexions : le serveur vérifie qu'on ne
      // reprend le rôle d'hôte (et le /ban qui va avec) qu'à un hôte vraiment
      // parti, et qu'on ne confie à l'ordinateur qu'une place libérée.
      if (msg.name === "reprendreHote" && this.connected(id, m.G?.hote)) return;
      if (msg.name === "devenirBot" && m.players[msg.args?.[0]]?.name) return;
      const was = FICHE.finished(this.tables.get(id).G);
      if (this.tables.move(id, att.seat, msg.name, msg.args)) {
        await this.save(id);
        if (!was && FICHE.finished(this.tables.get(id).G)) await this.record(id);
        this.broadcast(id);
        // Le lobby ne l'appelle que s'il est ouvert : ici, une partie où
        // plus personne ne joue (bots seuls) se ferme aussi à temps.
        await this.maintain();
      }
    }
  }

  // Les autres voient le siège déconnecté (reprise d'hôte, voir session.js) :
  // la connexion fermée ne compte plus, même avant de quitter la liste.
  webSocketClose(ws) {
    const att = ws.deserializeAttachment();
    try {
      ws.serializeAttachment({ ...att, seat: null, ready: false });
      ws.close(1000, "Fin");
    } catch {
      // déjà fermée
    }
    if (att?.id) this.broadcast(att.id);
    if (att?.id && att.name) this.relay(att.id, { type: "watchers", names: this.watchers(att.id) });
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
