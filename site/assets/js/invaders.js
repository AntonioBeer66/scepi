// SCEP Invaders, le jeu d'arcade du club. Servi tel quel (pas de build) : ni
// « ?. », ni « ?? », ni roundRect, pour les WebView Android anciennes.
// La simulation (createState, step) ne touche pas à la page : tests/invaders.test.js
// la fait tourner dans Node. Le reste dessine, écoute et annonce.
(function (root) {
  "use strict";

  var W = 336;
  var H = 448;
  var STEP = 1 / 60;
  var SHIP_Y = 410; // centre du vaisseau
  var SUITS = ["h", "s", "d", "c"];
  var COINCHE_TIME = 8;
  var CELL = 3; // taille d'un morceau de bouclier
  var SHIELD_Y = 340;
  var SHIELD = [
    "..##########..",
    ".############.",
    "##############",
    "##############",
    "##############",
    "##############",
    "####......####",
    "###........###",
  ];

  /* Simulation -------------------------------------------------------- */

  function seededRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createState(random) {
    var s = {
      random: random || Math.random,
      over: false,
      wave: 0,
      score: 0,
      lives: 3,
      player: { x: W / 2, cool: 0, down: 0, safe: 0 },
      invaders: [],
      total: 0,
      dir: 1,
      frame: 0,
      marchIn: 0,
      bombIn: 0,
      saucerIn: 0,
      shots: [],
      bombs: [],
      drops: [],
      shields: [],
      saucer: null,
      boss: null,
      suits: { h: false, s: false, d: false, c: false },
      coinche: 0,
      rest: 0,
      events: [],
    };
    nextWave(s);
    return s;
  }

  function emit(s, type, x, y, value) {
    s.events.push({ type: type, x: x, y: y, value: value });
  }

  function nextWave(s) {
    var i, r, c;
    s.wave++;
    s.shots = [];
    s.bombs = [];
    s.invaders = [];
    s.boss = null;
    s.saucer = null;
    s.dir = 1;
    s.marchIn = 0.8;
    s.bombIn = 2;
    s.saucerIn = 9 + s.random() * 8;
    s.shields = [];
    for (i = 0; i < 4; i++)
      for (r = 0; r < SHIELD.length; r++)
        for (c = 0; c < SHIELD[r].length; c++)
          if (SHIELD[r].charAt(c) === "#")
            s.shields.push({ x: 27 + i * 80 + c * CELL, y: SHIELD_Y + r * CELL });

    if (s.wave % 4 === 0) {
      var hp = 16 + 6 * (s.wave / 4 - 1);
      s.boss = { x: W / 2, y: 92, hp: hp, max: hp, t: 0 };
      s.total = 0;
    } else {
      var rows = s.wave === 1 ? 4 : 5;
      var cols = 8;
      var top = 44 + Math.min(s.wave - 1, 5) * 8;
      for (r = 0; r < rows; r++)
        for (c = 0; c < cols; c++)
          s.invaders.push({
            x: 40 + c * 30,
            y: top + r * 26,
            kind: r === 0 ? 0 : r < 3 ? 1 : 2,
            suit: null,
          });
      s.total = s.invaders.length;
      // Deux porteurs par couleur, tirés au hasard dans la vague.
      for (i = 0; i < 8; i++) {
        var target;
        do target = s.invaders[Math.floor(s.random() * s.total)];
        while (target.suit);
        target.suit = SUITS[i % 4];
      }
    }
    emit(s, s.boss ? "boss" : "wave", W / 2, H / 2, s.wave);
  }

  function score(s, points, x, y) {
    var won = points * (s.coinche > 0 ? 2 : 1);
    s.score += won;
    emit(s, "points", x, y, won);
  }

  function near(a, b, dx, dy) {
    return Math.abs(a.x - b.x) < dx && Math.abs(a.y - b.y) < dy;
  }

  // Un tir qui touche un bouclier en arrache quelques morceaux.
  function hitShield(s, shot) {
    if (shot.y < SHIELD_Y - 5 || shot.y > SHIELD_Y + SHIELD.length * CELL + 5) return false;
    var hit = false;
    var i, c;
    for (i = 0; i < s.shields.length && !hit; i++) {
      c = s.shields[i];
      hit = Math.abs(c.x + 1.5 - shot.x) < 3 && Math.abs(c.y + 1.5 - shot.y) < 5;
    }
    if (!hit) return false;
    s.shields = s.shields.filter(function (cell) {
      var dx = cell.x + 1.5 - shot.x;
      var dy = cell.y + 1.5 - shot.y;
      return dx * dx + dy * dy > 38 + s.random() * 34;
    });
    emit(s, "crumble", shot.x, shot.y);
    return true;
  }

  function dropSuit(s, x, y, suit) {
    s.drops.push({ x: Math.max(14, Math.min(W - 14, x)), y: y, suit: suit });
  }

  function missingSuit(s) {
    var missing = SUITS.filter(function (k) {
      return !s.suits[k];
    });
    return missing[Math.floor(s.random() * missing.length)];
  }

  function hurt(s) {
    s.lives--;
    s.bombs = [];
    emit(s, "hurt", s.player.x, SHIP_Y);
    if (s.lives <= 0) end(s);
    else s.player.down = 1.1;
  }

  function end(s) {
    s.over = true;
    emit(s, "over", s.player.x, SHIP_Y);
  }

  function march(s) {
    var inv = s.invaders;
    var i;
    var edge = false;
    var way = s.dir;
    for (i = 0; i < inv.length; i++) {
      var x = inv[i].x + s.dir * 6;
      if (x < 16 || x > W - 16) edge = true;
    }
    for (i = 0; i < inv.length; i++) {
      if (edge) inv[i].y += 10;
      else inv[i].x += s.dir * 6;
    }
    if (edge) s.dir = -s.dir;
    s.frame++;
    emit(s, "march", edge ? 0 : way * 6, edge ? 10 : 0, s.frame);
    // Les boucliers cèdent sous la troupe ; si elle atteint le vaisseau, c'est fini.
    for (i = 0; i < inv.length; i++) {
      if (inv[i].y > SHIP_Y - 18) return end(s);
      if (inv[i].y > SHIELD_Y - 12) crush(s, inv[i]);
    }
  }

  function crush(s, v) {
    s.shields = s.shields.filter(function (c) {
      return Math.abs(c.x - v.x) > 13 || Math.abs(c.y - v.y) > 12;
    });
  }

  function bomb(s, x, y, vx) {
    s.bombs.push({ x: x, y: y, vx: vx || 0, vy: Math.min(118 + s.wave * 10, 220) });
  }

  function enemyFire(s) {
    var pace = Math.max(0.42, 1.35 - s.wave * 0.11);
    s.bombIn = pace * (0.7 + s.random() * 0.6);
    if (s.boss) {
      var spread = s.boss.hp < s.boss.max / 2 ? 2 : 1;
      var aim = Math.max(-50, Math.min(50, (s.player.x - s.boss.x) / 2.4));
      for (var k = -spread; k <= spread; k++)
        if (k || spread === 1) bomb(s, s.boss.x + k * 12, s.boss.y + 26, aim + k * 26);
      s.bombIn = s.bombIn * 0.8 + 0.5;
      emit(s, "bomb", s.boss.x, s.boss.y);
      return;
    }
    if (!s.invaders.length) return;
    var pick = s.invaders[Math.floor(s.random() * s.invaders.length)];
    var aimed = s.random() < 0.3;
    var i, v;
    for (i = 0; aimed && i < s.invaders.length; i++) {
      v = s.invaders[i];
      if (Math.abs(v.x - s.player.x) < Math.abs(pick.x - s.player.x)) pick = v;
    }
    // Seul le plus bas de la colonne tire.
    for (i = 0; i < s.invaders.length; i++) {
      v = s.invaders[i];
      if (Math.abs(v.x - pick.x) < 2 && v.y > pick.y) pick = v;
    }
    bomb(s, pick.x, pick.y + 10);
    emit(s, "bomb", pick.x, pick.y);
  }

  function movePlayer(s, input, dt) {
    var p = s.player;
    p.cool -= dt;
    if (p.safe > 0) p.safe -= dt;
    if (p.down > 0) {
      p.down -= dt;
      if (p.down <= 0) p.safe = 2;
      return;
    }
    if (typeof input.target === "number") {
      var gap = input.target - p.x;
      p.x += Math.max(-440 * dt, Math.min(440 * dt, gap));
    } else {
      p.x += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 200 * dt;
    }
    p.x = Math.max(16, Math.min(W - 16, p.x));
    if (input.fire && p.cool <= 0 && s.shots.length < 3 && s.rest <= 0) {
      p.cool = 0.3;
      s.shots.push({ x: p.x, y: SHIP_Y - 14 });
      emit(s, "shoot", p.x, SHIP_Y - 14);
    }
  }

  // Renvoie true si le tir est consommé.
  function shotHits(s, shot) {
    var i, v;
    for (i = 0; i < s.invaders.length; i++) {
      v = s.invaders[i];
      if (!near(shot, v, 13, 12)) continue;
      s.invaders.splice(i, 1);
      emit(s, "kill", v.x, v.y, v.suit ? 3 : v.kind);
      score(s, (3 - v.kind) * 10 + (v.suit ? 10 : 0), v.x, v.y);
      if (v.suit) dropSuit(s, v.x, v.y, v.suit);
      return true;
    }
    if (s.saucer && near(shot, s.saucer, 19, 10)) {
      emit(s, "kill", s.saucer.x, s.saucer.y, 1);
      score(s, [100, 150, 200, 300][Math.floor(s.random() * 4)], s.saucer.x, s.saucer.y);
      dropSuit(s, s.saucer.x, s.saucer.y, missingSuit(s));
      s.saucer = null;
      return true;
    }
    var b = s.boss;
    if (b && near(shot, b, 34, 22)) {
      b.hp--;
      emit(s, "chip", shot.x, shot.y);
      score(s, 10, shot.x, shot.y - 10);
      if (b.hp > 0 && b.hp % 5 === 0) dropSuit(s, b.x, b.y + 20, missingSuit(s));
      if (b.hp <= 0) {
        emit(s, "bossdown", b.x, b.y);
        score(s, 500 * (s.wave / 4), b.x, b.y);
        s.boss = null;
        s.bombs = [];
      }
      return true;
    }
    return hitShield(s, shot);
  }

  function collect(s, suit) {
    if (s.suits[suit]) {
      score(s, 50, s.player.x, SHIP_Y - 22);
    } else {
      s.suits[suit] = true;
    }
    emit(s, "card", s.player.x, SHIP_Y - 10, suit);
    if (SUITS.every(function (k) { return s.suits[k]; })) {
      s.suits = { h: false, s: false, d: false, c: false };
      s.coinche = COINCHE_TIME;
      emit(s, "coinche", W / 2, H / 2);
    }
  }

  function step(s, input, dt) {
    s.events = [];
    if (s.over) return s;
    var p = s.player;
    if (s.coinche > 0) s.coinche = Math.max(0, s.coinche - dt);
    movePlayer(s, input, dt);

    s.shots = s.shots.filter(function (shot) {
      shot.y -= 400 * dt;
      return shot.y > -8 && !shotHits(s, shot);
    });

    s.bombs = s.bombs.filter(function (b) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      return b.y < H + 8 && !hitShield(s, b);
    });
    if (p.down <= 0 && p.safe <= 0) {
      for (var i = 0; i < s.bombs.length; i++) {
        if (Math.abs(s.bombs[i].x - p.x) < 11 && Math.abs(s.bombs[i].y - SHIP_Y) < 10) {
          hurt(s);
          break;
        }
      }
      if (s.over) return s;
    }

    s.drops = s.drops.filter(function (d) {
      d.y += 85 * dt;
      if (p.down <= 0 && Math.abs(d.x - p.x) < 22 && Math.abs(d.y - SHIP_Y) < 16) {
        collect(s, d.suit);
        return false;
      }
      return d.y < H + 12;
    });

    if (s.rest > 0) {
      s.rest -= dt;
      if (s.rest <= 0) nextWave(s);
      return s;
    }
    if (!s.invaders.length && !s.boss) {
      s.rest = 1.8; // le temps de ramasser les dernières cartes
      s.bombs = [];
      s.saucer = null;
      score(s, 50 * s.wave, W / 2, H / 2);
      emit(s, "clear", W / 2, H / 2, s.wave);
      return s;
    }
    if (p.down > 0) return s; // la troupe attend le nouveau vaisseau

    if (s.boss) {
      s.boss.t += dt;
      s.boss.x = W / 2 + Math.sin(s.boss.t * (0.8 + s.wave * 0.02)) * 116;
      s.boss.y = 92 + Math.sin(s.boss.t * 1.7) * 14;
      s.frame = Math.floor(s.boss.t * 3);
    } else {
      s.marchIn -= dt;
      if (s.marchIn <= 0) {
        var left = s.invaders.length / s.total;
        s.marchIn = (0.07 + 0.5 * left) * Math.max(0.55, 1 - (s.wave - 1) * 0.06);
        march(s);
        if (s.over) return s;
      }
      s.saucerIn -= dt;
      if (!s.saucer && s.saucerIn <= 0) {
        var way = s.random() < 0.5 ? 1 : -1;
        s.saucer = { x: way > 0 ? -20 : W + 20, y: 20, dir: way };
        s.saucerIn = 16 + s.random() * 10;
        emit(s, "saucer", 0, 0);
      }
      if (s.saucer) {
        s.saucer.x += s.saucer.dir * 62 * dt;
        if (s.saucer.x < -24 || s.saucer.x > W + 24) s.saucer = null;
      }
    }
    s.bombIn -= dt;
    if (s.bombIn <= 0) enemyFire(s);
    return s;
  }

  root.ScepInvaders = {
    W: W,
    H: H,
    STEP: STEP,
    SHIP_Y: SHIP_Y,
    seededRandom: seededRandom,
    createState: createState,
    step: step,
  };

  if (typeof document === "undefined") return;

  /* Dessins ------------------------------------------------------------ */

  var GOLD = "#f6c62c";
  var ORANGE = "#da7a2c";
  var BRICK = "#e2614a"; // la brique du site, éclaircie pour ressortir sur le violet
  var WHITE = "#fff8e8";
  var DARK = "#180a2e";
  var DUSK = "#8f78bd"; // étoiles : le crème est réservé aux tirs ennemis, aux cartes et au vaisseau
  // La borne de 1978 avait un écran noir et blanc, coloré par des bandes de
  // cellophane : envahisseurs, boucliers et tirs prennent la teinte de leur hauteur.
  // Mêmes limites (57, 109, 265 sur 448) pour le fond de la page, dans invaders.css.
  var FILM = [GOLD, "#e59a2e", ORANGE, BRICK];
  function band(y) {
    return y < 57 ? 0 : y < 109 ? 1 : y < 265 ? 2 : 3;
  }
  var SUIT_CHARS = { h: "♥", s: "♠", d: "♦", c: "♣" };
  var INK = { g: GOLD, l: ORANGE, w: WHITE, r: BRICK, d: DARK };
  // Hors cellophane : le vaisseau garde le blanc de l'écran.
  var PLAIN = { g: WHITE, l: BRICK, w: WHITE, d: DARK };

  // Moitiés gauches : la colonne de droite est l'axe de symétrie.
  var HALVES = {
    // Méduse à un seul œil
    a0: ["...lll", "..llll", ".llwww", ".llwdd", ".llwww", "..llll", ".l.l.l", "l..l.."],
    a1: ["...lll", "..llll", ".llwww", ".llwdd", ".llwww", "..llll", "..l.l.", "..l..l"],
    b0: ["...ggg", ".ggggg", "gg..gg", "gg.wgg", "gggggg", ".ggggg", ".g.g.g", "g.g.g."],
    b1: ["...ggg", ".ggggg", "gg..gg", "ggw.gg", "gggggg", ".ggggg", "g.g.g.", ".g.g.g"],
    // Manette sur pattes : les croix font les yeux
    c0: [".www..", "wwwwww", "wwdwww", "wdddwl", "wwdwww", "wwwwww", "www...", "ww...."],
    c1: ["......", ".wwwww", "wwdwww", "wdddwl", "wwdwww", "wwwwww", ".www..", "..ww.."],
    ship: ["......w", ".....gg", ".....gd", "....ggd", "g...ggg", "g..gggg", "gg.gggl", "ggggggg", ".gg..gg"],
    saucer: [".....www", "...wwddw", "..llllll", "llgllgll", ".llllll.", "..ll...."],
    boss0: [
      "..g.....g..g", "..gg...gg.gg", "..gggggggggg", "..grggggrggg", ".lllllllllll",
      "llllllllllll", "lllwwwllllll", "lllwddllllll", "lllwddllllll", "llllllllllll",
      "l.llllldwdwd", "l.lllllldddd", "...lll.lllll", "..lll...ll..", ".lll.....ll.",
    ],
    boss1: [
      "..g.....g..g", "..gg...gg.gg", "..gggggggggg", "..grggggrggg", ".lllllllllll",
      "llllllllllll", "lllwwwllllll", "lllddwllllll", "lllddwllllll", "llllllllllll",
      "l.llllldwdwd", "l.lllllldddd", "l..lll.lllll", "....lll.ll..", "....lll.lll.",
    ],
  };
  var PIPS = {
    h: [".##.##.", "#######", "#######", "#######", ".#####.", "..###..", "...#..."],
    s: ["...#...", "..###..", ".#####.", "#######", "##.#.##", "...#...", "..###.."],
    d: ["...#...", "..###..", ".#####.", "#######", ".#####.", "..###..", "...#..."],
    c: ["..###..", "..###..", "#######", "#######", "##.#.##", "...#...", "..###.."],
  };

  function bitmap(rows, ink) {
    var c = document.createElement("canvas");
    c.width = rows[0].length;
    c.height = rows.length;
    var g = c.getContext("2d");
    rows.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        var color = ink[row.charAt(x)];
        if (!color) continue;
        g.fillStyle = color;
        g.fillRect(x, y, 1, 1);
      }
    });
    return c;
  }

  function mirror(rows) {
    return rows.map(function (row) {
      return row + row.slice(0, -1).split("").reverse().join("");
    });
  }

  // Le porteur est une carte à jouer sur pattes.
  function cardRows(suit, frame) {
    var rows = PIPS[suit].map(function (row, y) {
      var arm = y === (frame ? 2 : 4) ? "w" : ".";
      return arm + "w" + row.replace(/#/g, "p").replace(/\./g, "w") + "w" + arm;
    });
    rows.unshift(".wwwwwwwww.");
    rows.push(".wwwwwwwww.");
    rows.push(frame ? "..w.....w.." : "...w...w...");
    rows.push(frame ? ".ww.....ww." : "...ww.ww...");
    return rows;
  }

  function makeSprites() {
    var set = {};
    Object.keys(HALVES).forEach(function (k) {
      set[k] = bitmap(mirror(HALVES[k]), k === "ship" ? PLAIN : INK);
      set[k + "!"] = bitmap(mirror(HALVES[k]), { g: WHITE, l: WHITE, w: WHITE, r: WHITE });
      if (k.length === 2)
        FILM.forEach(function (tint, n) {
          set[k + n] = bitmap(mirror(HALVES[k]), { g: tint, l: tint, w: tint, d: DARK });
        });
    });
    SUITS.forEach(function (k) {
      var ink = { w: WHITE, p: k === "h" || k === "d" ? "#b43c2e" : "#24123f" };
      set["card" + k + 0] = bitmap(cardRows(k, 0), ink);
      set["card" + k + 1] = bitmap(cardRows(k, 1), ink);
      set["drop" + k] = bitmap(
        ["wwwwwwwww"].concat(
          PIPS[k].map(function (row) {
            return "w" + row.replace(/#/g, "p").replace(/\./g, "w") + "w";
          }),
          ["wwwwwwwww"],
        ),
        ink,
      );
    });
    return set;
  }

  /* Page ---------------------------------------------------------------- */

  function t(fr, en) {
    return root.i18n ? root.i18n.t(fr, en) : fr;
  }

  function number(n) {
    return String(n).replace(/\B(?=(\d{3})+$)/g, t("\u202f", ","));
  }

  function readBest() {
    try {
      return Math.max(0, parseInt(localStorage.getItem("scepi-invaders-best"), 10) || 0);
    } catch (e) {
      return 0;
    }
  }

  // Chrome Android limite la page à 60 images/s, pas les workers : comme pour la
  // coinche (src/coinche/client/horloge.js), un worker donne le rythme et on
  // dessine dans un canevas détaché. Ailleurs : requestAnimationFrame.
  function pacer(canvas) {
    var pace = {
      surface: canvas,
      ask: function (callback) { root.requestAnimationFrame(callback); },
    };
    var ua = navigator.userAgent;
    // Les tablettes se disent « X11; Linux » : l'écran tactile les trahit.
    var limited =
      /Chrome\//.test(ua) && ua.indexOf("; wv)") < 0 &&
      (/Android/.test(ua) || (/X11; Linux/.test(ua) && navigator.maxTouchPoints > 0));
    if (!limited || !root.Worker || !canvas.transferControlToOffscreen) return pace;
    var worker;
    try {
      if (!new OffscreenCanvas(1, 1).getContext("2d")) return pace;
      var code = "onmessage = function () { requestAnimationFrame(function (t) { postMessage(performance.timeOrigin + t); }); };";
      var url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      pace.surface = canvas.transferControlToOffscreen();
    } catch (e) {
      if (worker) worker.terminate();
      return pace;
    }
    var next = null; // une seule image demandée à la fois
    var page = pace.ask;
    pace.ask = function (callback) {
      if (!next) worker.postMessage(0);
      next = callback;
    };
    worker.onmessage = function (e) {
      var callback = next;
      next = null;
      if (callback) callback(e.data - performance.timeOrigin);
    };
    // Worker refusé ou en panne : le rythme de la page.
    worker.onerror = function () {
      worker.onmessage = null;
      pace.ask = page;
      if (next) page(next);
      next = null;
    };
    return pace;
  }

  function mount(host) {
    host.innerHTML =
      '<div class="inv-hud">' +
      '<p class="inv-stat"><span>Score</span><strong data-inv="score">0</strong></p>' +
      '<p class="inv-suits" data-inv="suits"></p>' +
      '<p class="inv-stat inv-stat-end"><span data-inv="livesLabel"></span><strong data-inv="lives"></strong></p>' +
      "</div>" +
      '<div class="inv-stage"><canvas tabindex="-1" role="img"></canvas>' +
      '<div class="inv-overlay" data-inv="overlay"><p class="inv-title" data-inv="title"></p>' +
      '<p class="inv-big" data-inv="big"></p><p class="inv-text" data-inv="text"></p>' +
      '<div class="inv-actions"><button type="button" class="button primary" data-inv="play"></button>' +
      '<button type="button" class="button outline" data-inv="share"></button></div>' +
      '<p class="inv-note" data-inv="note" role="status"></p></div></div>' +
      '<div class="inv-bar"><p class="inv-best"><span data-inv="bestLabel"></span> <strong data-inv="best"></strong></p>' +
      '<button type="button" class="inv-tool" data-inv="sound" aria-pressed="false"></button>' +
      '<button type="button" class="inv-tool" data-inv="pause"></button></div>' +
      '<p class="inv-live" data-inv="live" aria-live="polite"></p>';

    var ui = {};
    Array.prototype.forEach.call(host.querySelectorAll("[data-inv]"), function (el) {
      ui[el.getAttribute("data-inv")] = el;
    });
    var canvas = host.querySelector("canvas");
    var pace = canvas.getContext && pacer(canvas);
    var surface = pace && pace.surface;
    var ctx = surface && surface.getContext("2d");
    if (!ctx) {
      host.textContent = t("Ton navigateur ne peut pas afficher le jeu.", "Your browser cannot display the game.");
      return;
    }

    canvas.setAttribute(
      "aria-label",
      t(
        "Aire de jeu : ton vaisseau en bas, les envahisseurs descendent du haut.",
        "Play area: your ship at the bottom, invaders coming down from the top.",
      ),
    );
    ui.livesLabel.textContent = t("Vies", "Lives");
    ui.bestLabel.textContent = t("Record", "Best");
    ui.pause.textContent = "Pause";
    ui.share.textContent = t("Partager mon score", "Share my score");

    var sprites = makeSprites();
    var motion = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
    var touch = root.matchMedia && root.matchMedia("(pointer: coarse)").matches;
    var best = readBest();
    var mode = "idle"; // idle, play, pause, over
    var state = createState(seededRandom(7));
    var keys = { left: false, right: false, fire: false };
    var finger = null; // position visée
    var fingerId = null; // le doigt suivi ; les autres sont ignorés
    var scale = 1;
    var last = 0;
    var running = false; // une image est déjà demandée
    var slide = { x: 0, y: 0 }; // reste du dernier pas de la troupe, à l'écran seulement
    var clock = 0;
    var bits = []; // éclats
    var floats = []; // points gagnés
    var banner = null;
    var shake = 0;
    var chip = 0;
    var stars = [];
    var starRandom = seededRandom(42);
    for (var i = 0; i < 70; i++)
      stars.push({
        x: starRandom() * W,
        y: starRandom() * H,
        depth: 0.3 + starRandom() * 0.7,
        color: starRandom() < 0.12 ? GOLD : starRandom() < 0.3 ? ORANGE : DUSK,
      });

    ui.lives.innerHTML = "";
    var lifeIcons = [0, 1, 2].map(function () {
      var img = document.createElement("img");
      img.src = sprites.ship.toDataURL();
      img.alt = "";
      img.width = 20;
      img.height = 14;
      ui.lives.appendChild(img);
      return img;
    });
    var livesText = document.createElement("span");
    livesText.className = "inv-live";
    ui.lives.appendChild(livesText);
    var suitIcons = {};
    SUITS.forEach(function (k) {
      var el = document.createElement("span");
      el.textContent = SUIT_CHARS[k] + "\ufe0e";
      el.className = k === "h" || k === "d" ? "is-red" : "";
      el.setAttribute("aria-hidden", "true");
      ui.suits.appendChild(el);
      suitIcons[k] = el;
    });

    /* Sons : synthétisés, coupés au départ -------------------------------- */
    var audio = null;
    var sound = false;

    function beep(type, from, to, length, volume, delay) {
      if (!sound || !audio) return;
      var at = audio.currentTime + (delay || 0);
      var osc = audio.createOscillator();
      var gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + length);
      gain.gain.setValueAtTime(volume, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(at);
      osc.stop(at + length);
    }

    var SOUNDS = {
      shoot: function () { beep("square", 760, 190, 0.12, 0.035); },
      kill: function () { beep("square", 240, 60, 0.15, 0.06); },
      chip: function () { beep("square", 330, 220, 0.05, 0.04); },
      card: function () { beep("triangle", 660, 990, 0.12, 0.12); },
      hurt: function () { beep("sawtooth", 300, 40, 0.6, 0.1); },
      saucer: function () { beep("sine", 500, 900, 0.5, 0.05); },
      march: function (v) { var f = [98, 87, 78, 73][v % 4]; beep("triangle", f, f * 0.8, 0.09, 0.14); },
      bossdown: function () { beep("sawtooth", 200, 30, 0.9, 0.12); },
      clear: function () { [392, 494, 587].forEach(function (f, n) { beep("triangle", f, f, 0.16, 0.1, n * 0.1); }); },
      coinche: function () { [523, 659, 784, 1047].forEach(function (f, n) { beep("square", f, f, 0.16, 0.05, n * 0.08); }); },
      over: function () { [330, 262, 196].forEach(function (f, n) { beep("triangle", f, f * 0.95, 0.3, 0.12, n * 0.22); }); },
    };

    function showSound() {
      ui.sound.textContent = sound ? t("Son activé", "Sound on") : t("Son coupé", "Sound off");
      ui.sound.setAttribute("aria-pressed", String(sound));
      ui.sound.setAttribute("aria-label", t("Son", "Sound"));
    }

    ui.sound.addEventListener("click", function () {
      var Audio = root.AudioContext || root.webkitAudioContext;
      if (!audio && Audio) {
        try {
          audio = new Audio();
        } catch (e) {}
      }
      sound = !sound && !!audio;
      if (sound && audio.resume) audio.resume();
      showSound();
      beep("triangle", 440, 660, 0.12, 0.1);
      if (mode === "play") canvas.focus({ preventScroll: true });
    });

    /* Dessin ---------------------------------------------------------------- */

    function sprite(name, x, y, size) {
      var img = sprites[name];
      var w = img.width * size;
      var h = img.height * size;
      // Calé sur les pixels de l'écran : bords nets à toute échelle.
      var left = Math.round((x - w / 2) * scale);
      var top = Math.round((y - h / 2) * scale);
      ctx.drawImage(img, left, top, Math.round(w * scale), Math.round(h * scale));
    }

    function box(x, y, w, h, color) {
      ctx.fillStyle = color;
      var left = Math.round(x * scale);
      var top = Math.round(y * scale);
      ctx.fillRect(left, top, Math.round((x + w) * scale) - left, Math.round((y + h) * scale) - top);
    }

    function label(text, x, y, size, color, weight) {
      ctx.font = (weight || 700) + " " + Math.round(size * scale) + 'px "Anybody", "Arial Black", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      ctx.fillText(text, Math.round(x * scale), Math.round(y * scale));
    }

    function draw() {
      var s = state;
      var calm = motion.matches;
      var i, v;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = DARK;
      ctx.fillRect(0, 0, surface.width, surface.height);

      if (shake > 0 && !calm)
        ctx.translate((Math.random() - 0.5) * shake * 14 * scale, (Math.random() - 0.5) * shake * 14 * scale);

      for (i = 0; i < stars.length; i++) {
        v = stars[i];
        ctx.globalAlpha = v.depth * 0.6;
        var y = calm ? v.y : (v.y + clock * v.depth * (s.coinche > 0 ? 60 : 9)) % H;
        box(v.x, y, v.depth > 0.75 ? 2 : 1, v.depth > 0.75 ? 2 : 1, v.color);
      }
      ctx.globalAlpha = 1;
      box(0, H - 14, W, 1, BRICK);

      for (i = 0; i < s.shields.length; i++) box(s.shields[i].x, s.shields[i].y, CELL, CELL, BRICK);

      var f = s.frame % 2;
      for (i = 0; i < s.invaders.length; i++) {
        v = s.invaders[i];
        sprite(v.suit ? "card" + v.suit + f : "abc".charAt(v.kind) + f + band(v.y), v.x - (calm ? 0 : slide.x), v.y - (calm ? 0 : slide.y), 2);
      }
      if (s.saucer) sprite("saucer", s.saucer.x, s.saucer.y, 2);
      if (s.boss) {
        sprite("boss" + f + (chip > 0 && !calm ? "!" : ""), s.boss.x, s.boss.y, 3);
        box(W / 2 - 80, 24, 160, 5, "#ffffff24");
        box(W / 2 - 80, 24, (160 * s.boss.hp) / s.boss.max, 5, GOLD);
      }

      for (i = 0; i < s.drops.length; i++) {
        v = s.drops[i];
        sprite("drop" + v.suit, v.x, v.y, 2);
      }
      for (i = 0; i < s.shots.length; i++) {
        v = s.shots[i];
        var tint = s.coinche > 0 ? WHITE : FILM[band(v.y)];
        box(v.x - 1.5, v.y - 6, 3, 9, tint);
        box(v.x - 1.5, v.y + 3, 3, 7, tint + "55");
      }
      for (i = 0; i < s.bombs.length; i++) {
        v = s.bombs[i];
        var zig = Math.floor(v.y / 7) % 2 ? 2 : -2;
        box(v.x - 1.5 + zig, v.y - 6, 3, 4, WHITE);
        box(v.x - 1.5, v.y - 2, 3, 4, WHITE);
        box(v.x - 1.5 - zig, v.y + 2, 3, 4, WHITE);
      }

      var p = s.player;
      if (p.down <= 0 && !s.over) {
        if (p.safe > 0) ctx.globalAlpha = calm || Math.floor(p.safe * 10) % 2 ? 0.45 : 1;
        sprite("ship", p.x, SHIP_Y, 2);
        if (!calm && mode === "play") {
          var flame = 4 + (Math.floor(clock * 20) % 3) * 2;
          box(p.x - 8, SHIP_Y + 9, 3, flame, GOLD);
          box(p.x + 5, SHIP_Y + 9, 3, flame, GOLD);
        }
        ctx.globalAlpha = 1;
      }

      for (i = 0; i < bits.length; i++) {
        v = bits[i];
        ctx.globalAlpha = Math.max(0, v.life / v.span);
        box(v.x, v.y, v.size, v.size, v.color);
      }
      for (i = 0; i < floats.length; i++) {
        v = floats[i];
        ctx.globalAlpha = Math.min(1, v.life * 3);
        label(v.text, Math.max(20, Math.min(W - 20, v.x)), v.y - (calm ? 0 : (0.7 - v.life) * 26), 12, v.color);
      }
      ctx.globalAlpha = 1;

      if (s.coinche > 0 && mode !== "over") {
        box(0, 0, W, 3, "#f6c62c44");
        box(0, 0, (W * s.coinche) / COINCHE_TIME, 3, GOLD);
        label("×2", W - 22, 22, 20, GOLD, 800);
      }
      if (banner) {
        var grow = calm ? 1 : 1 + Math.max(0, banner.life - banner.span + 0.18) * 1.6;
        ctx.globalAlpha = Math.min(1, banner.life * 4);
        label(banner.text, W / 2, 262, banner.size * grow, banner.color, 800);
        if (banner.sub) label(banner.sub, W / 2, 290, 13, WHITE, 600);
        ctx.globalAlpha = 1;
      }
    }

    function burst(x, y, color, count, force) {
      if (motion.matches) return;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var speed = force * (0.3 + Math.random() * 0.7);
        var life = 0.3 + Math.random() * 0.4;
        bits.push({
          x: x, y: y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
          size: 2 + Math.floor(Math.random() * 2), life: life, span: life, color: color,
        });
      }
    }

    function say(text, sub, color, size, span) {
      banner = { text: text, sub: sub, color: color, size: size, life: span, span: span };
    }

    function react(e) {
      if (SOUNDS[e.type]) SOUNDS[e.type](e.value);
      if (e.type === "march") {
        slide.x += e.x;
        slide.y += e.y;
      } else if (e.type === "kill") burst(e.x, e.y, e.value === 3 ? WHITE : FILM[band(e.y)], 12, 120);
      else if (e.type === "crumble") burst(e.x, e.y, BRICK, 4, 60);
      else if (e.type === "chip") {
        chip = 0.06;
        burst(e.x, e.y, GOLD, 5, 90);
      } else if (e.type === "card") burst(e.x, e.y, WHITE, 8, 90);
      else if (e.type === "points")
        floats.push({ x: e.x, y: e.y, text: "+" + number(e.value), life: 0.7, color: state.coinche > 0 ? GOLD : WHITE });
      else if (e.type === "hurt") {
        shake = 0.4;
        burst(e.x, e.y, WHITE, 30, 170);
      } else if (e.type === "bossdown") {
        shake = 0.5;
        burst(e.x, e.y, ORANGE, 40, 220);
        burst(e.x, e.y, GOLD, 24, 180);
      } else if (e.type === "coinche") {
        say(t("Coinche !", "Coinche!"), t("Points doublés pendant 8 secondes", "Double points for 8 seconds"), GOLD, 46, 1.6);
        burst(W / 2, 262, GOLD, 40, 260);
      } else if (e.type === "wave" || e.type === "boss") {
        var name = t("Vague ", "Wave ") + e.value;
        var sub = e.type === "boss" ? t("Le roi des envahisseurs arrive", "Here comes the invader king") : "";
        say(name, sub, WHITE, 34, 1.5);
        ui.live.textContent = name + (sub ? ". " + sub + "." : ".");
      } else if (e.type === "over") finish();
    }

    var shown = {};
    function put(key, value, apply) {
      if (shown[key] === value) return;
      shown[key] = value;
      apply(value);
    }

    function hud() {
      put("score", state.score, function (v) { ui.score.textContent = number(v); });
      put("best", Math.max(best, mode === "idle" ? 0 : state.score), function (v) { ui.best.textContent = number(v); });
      put("lives", state.lives, function (v) {
        livesText.textContent = v;
        lifeIcons.forEach(function (img, n) { img.className = n < v ? "" : "is-lost"; });
      });
      SUITS.forEach(function (k) {
        put(k, state.suits[k] || state.coinche > 0, function (on) {
          suitIcons[k].classList.toggle("is-on", on);
        });
      });
    }

    /* Boucle ------------------------------------------------------------------ */

    function age(list, dt) {
      return list.filter(function (v) {
        v.life -= dt;
        if (v.vx !== undefined) {
          v.x += v.vx * dt;
          v.y += v.vy * dt;
        }
        return v.life > 0;
      });
    }

    function tick(now) {
      running = false;
      if (mode !== "play" && !(mode === "over" && bits.length)) return draw();
      var dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      clock += dt;
      var fade = Math.exp(-dt / 0.04);
      slide.x *= fade;
      slide.y *= fade;
      // Le temps exact de l'image, à 60 comme à 120 Hz, en pas de STEP au plus.
      var turns = Math.ceil(dt / STEP);
      for (var n = 0; n < turns && mode === "play"; n++) {
        step(state, { left: keys.left, right: keys.right, fire: keys.fire || finger !== null, target: finger }, dt / turns);
        state.events.forEach(react);
      }
      bits = age(bits, dt);
      floats = age(floats, dt);
      if (banner && (banner.life -= dt) <= 0) banner = null;
      shake = Math.max(0, shake - dt);
      chip = Math.max(0, chip - dt);
      hud();
      draw();
      ask();
    }

    function ask() {
      if (running) return;
      running = true;
      pace.ask(tick);
    }

    function resize() {
      var ratio = Math.min(2, root.devicePixelRatio || 1);
      var w = Math.round(canvas.clientWidth * ratio);
      if (!w) return;
      surface.width = w;
      surface.height = Math.round((w * H) / W);
      scale = w / W;
      draw();
    }

    /* Écrans ------------------------------------------------------------------- */

    function screen(title, big, text, action, shareable) {
      ui.title.textContent = title;
      ui.big.textContent = big;
      ui.big.hidden = !big;
      ui.text.textContent = text;
      ui.play.textContent = action;
      ui.share.hidden = !shareable;
      ui.note.textContent = "";
      ui.overlay.hidden = false;
      ui.overlay.classList.toggle("is-idle", mode === "idle");
      ui.pause.disabled = mode !== "play";
    }

    function run() {
      mode = "play";
      document.documentElement.classList.add("inv-playing");
      ui.overlay.hidden = true;
      ui.pause.disabled = false;
      keys.left = keys.right = keys.fire = false;
      release();
      last = performance.now();
      canvas.focus({ preventScroll: true });
      ask();
    }

    // Amène score, aire de jeu et boutons à l'écran, sous l'en-tête s'il est collant.
    function showStage() {
      var header = document.querySelector(".header");
      var sticky = header && root.getComputedStyle(header).position === "sticky";
      var top = sticky ? header.offsetHeight : 0;
      var r = host.getBoundingClientRect();
      var spare = root.innerHeight - top - r.height;
      root.scrollTo(0, root.pageYOffset + r.top - top - Math.max(0, Math.min(12, spare / 2)));
    }

    function start() {
      state = createState(Math.random);
      bits = [];
      floats = [];
      banner = null;
      shake = 0;
      slide.x = slide.y = 0;
      clock = 0;
      hud();
      state.events.forEach(react);
      // La vague 1 est annoncée avec le lancement.
      ui.live.textContent = t("C’est parti. Vague 1.", "Here we go. Wave 1.");
      run();
      showStage();
    }

    function pause() {
      if (mode !== "play") return;
      mode = "pause";
      screen("Pause", "", t("Les envahisseurs t’attendent.", "The invaders are waiting."), t("Reprendre", "Resume"), false);
      ui.live.textContent = "Pause.";
      ui.play.focus({ preventScroll: true });
    }

    function finish() {
      var record = state.score > best;
      mode = "over";
      document.documentElement.classList.remove("inv-playing");
      release();
      banner = null;
      floats = [];
      if (record) {
        best = state.score;
        try {
          localStorage.setItem("scepi-invaders-best", String(best));
        } catch (e) {}
      }
      var points = number(state.score);
      var line = record
        ? t("Nouveau record !", "New best!")
        : t("Ton record : ", "Your best: ") + number(best);
      screen(t("Partie terminée", "Game over"), points, line, t("Rejouer", "Play again"), true);
      ui.live.textContent = t("Partie terminée. Score : ", "Game over. Score: ") + points + ". " + line;
      // Un court délai : la barre d'espace encore enfoncée relancerait aussitôt.
      setTimeout(function () {
        if (mode === "over") ui.play.focus({ preventScroll: true });
      }, 700);
    }

    ui.play.addEventListener("click", function () {
      if (mode === "pause") run();
      else start();
    });
    ui.pause.addEventListener("click", pause);
    ui.share.addEventListener("click", function () {
      var url = "https://www.scepinvaders.com/jeux/invaders/";
      var text = t(
        "J’ai fait " + number(state.score) + " points à SCEP Invaders. Tu fais mieux ?",
        "I scored " + number(state.score) + " points in SCEP Invaders. Can you beat that?",
      );
      function byHand() {
        ui.note.textContent = text + " " + url;
      }
      if (navigator.share) {
        navigator.share({ text: text, url: url }).catch(function (e) {
          if (!e || e.name !== "AbortError") byHand();
        });
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text + " " + url).then(function () {
          ui.note.textContent = t("Score copié, colle-le où tu veux.", "Score copied, paste it anywhere.");
        }, byHand);
      } else byHand();
    });

    /* Commandes ------------------------------------------------------------------ */

    var KEYS = { arrowleft: "left", q: "left", a: "left", arrowright: "right", d: "right", " ": "fire", spacebar: "fire" };

    var held = false; // espace enfoncée pendant la partie, pas encore relâchée

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || !e.key) return;
      var key = e.key.toLowerCase();
      // Une touche restée enfoncée ne doit pas actionner « Reprendre » ou « Rejouer ».
      if (mode !== "play" && (e.repeat || held) && (KEYS[key] === "fire" || key === "enter")) {
        e.preventDefault();
        return;
      }
      if (mode === "play" && KEYS[key] === "fire") held = true;
      if (key === "p" && !e.repeat) {
        if (mode === "play") pause();
        else if (mode === "pause") run();
        return;
      }
      if (mode !== "play") return;
      var onButton = e.target.closest && e.target.closest("a, button");
      if (KEYS[key] && !(onButton && KEYS[key] === "fire")) {
        keys[KEYS[key]] = true;
        e.preventDefault();
      } else if (key === "arrowup" || key === "arrowdown") e.preventDefault();
    });
    document.addEventListener("keyup", function (e) {
      var name = e.key && KEYS[e.key.toLowerCase()];
      if (name) keys[name] = false;
      if (name === "fire") {
        if (held && mode !== "play") e.preventDefault();
        held = false;
      }
    });

    function follow(clientX) {
      var r = canvas.getBoundingClientRect();
      finger = ((clientX - r.left) / r.width) * W;
    }
    function release() {
      finger = null;
      fingerId = null;
    }
    if (root.PointerEvent) {
      canvas.addEventListener("pointerdown", function (e) {
        if (mode !== "play" || fingerId !== null) return;
        fingerId = e.pointerId;
        if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
        follow(e.clientX);
      });
      // pointermove suit le rythme de la page (60/s) ; la version brute, celui du doigt.
      canvas.addEventListener("onpointerrawupdate" in canvas ? "pointerrawupdate" : "pointermove", function (e) {
        if (e.pointerId === fingerId) follow(e.clientX);
      });
      var onUp = function (e) {
        if (e.pointerId === fingerId) release();
      };
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
    } else {
      var onTouch = function (e) {
        if (mode !== "play") return;
        e.preventDefault();
        for (var n = 0; n < e.changedTouches.length; n++) {
          var one = e.changedTouches[n];
          if (fingerId === null) fingerId = one.identifier;
          if (one.identifier === fingerId) follow(one.clientX);
        }
      };
      var onTouchEnd = function (e) {
        for (var n = 0; n < e.changedTouches.length; n++)
          if (e.changedTouches[n].identifier === fingerId) release();
        if (!e.touches.length) release();
      };
      canvas.addEventListener("touchstart", onTouch, { passive: false });
      canvas.addEventListener("touchmove", onTouch, { passive: false });
      canvas.addEventListener("touchend", onTouchEnd);
      canvas.addEventListener("touchcancel", onTouchEnd);
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pause();
    });
    root.addEventListener("blur", function () {
      held = false;
      pause();
    });
    root.addEventListener("resize", resize);

    showSound();
    hud();
    screen(
      t("Prêt ?", "Ready?"),
      "",
      touch
        ? t("Glisse le doigt pour bouger, le tir est automatique.", "Slide your finger to move, firing is automatic.")
        : t("Flèches pour bouger, espace pour tirer.", "Arrow keys to move, space to shoot."),
      t("Lancer la partie", "Start the game"),
      false,
    );
    resize();
    // À l'accueil, la troupe se dandine sans boucle d'animation.
    setInterval(function () {
      if (mode !== "idle" || document.hidden || motion.matches) return;
      state.frame++;
      draw();
    }, 600);
  }

  function init() {
    var host = document.querySelector("[data-invaders]");
    if (host) mount(host);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})(this);
