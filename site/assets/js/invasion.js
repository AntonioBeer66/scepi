// Surprise de l'accueil : cinq touchers rapides sur Invadachan (ou le code
// Konami) et les envahisseurs viennent voler les lettres du titre. Le vrai h1
// n'est jamais modifié : on anime une copie, puis on la retire.
// Avant le déclenchement : deux écouteurs, rien d'autre. Sans « ?. » ni « ?? »
// (vieilles WebView, voir main.js).
(function () {
  const mascot = document.querySelector(".home-art-mascot");
  const title = document.querySelector(".home-hero h1");
  if (!mascot || !title) return;

  const STEAL_MS = 9800; // fin des vols, puis tout rentre en 1,5 s environ
  const FALL_MS = 700;
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let stage = null; // calque de l'invasion en cours
  let letters = [];
  let ships = [];
  let frame = 0;
  let startedAt = 0;
  let retreating = false;
  let saved = 0;
  let width = 0;
  let toast = null;
  let toastTimer = 0;
  let loading = false;

  // Déclencheurs ------------------------------------------------------

  let taps = 0;
  let lastTap = 0;
  mascot.style.touchAction = "manipulation"; // pas de zoom au double toucher
  mascot.addEventListener("mousedown", (e) => e.preventDefault()); // ni de sélection de texte
  mascot.addEventListener("click", (e) => {
    taps = e.timeStamp - lastTap < 700 ? taps + 1 : 1;
    lastTap = e.timeStamp;
    if (mascot.animate && !calm.matches)
      mascot.animate([{ scale: "0.97" }, { scale: "1" }], { duration: 160, easing: "ease-out" });
    if (taps === 5) {
      taps = 0;
      trigger();
    }
  });

  const KONAMI = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a".split(" ");
  let step = 0;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      stop();
      hideToast();
      return;
    }
    if (!e.key || e.target.closest("input, textarea, select, [contenteditable]")) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === KONAMI[step]) step++;
    else if (key === KONAMI[0]) step = step === 2 ? 2 : 1; // trois « haut » de suite
    else step = 0;
    if (step === KONAMI.length) {
      step = 0;
      trigger();
    }
  });

  function trigger() {
    if (stage || loading) return;
    if (document.querySelector("link[data-invasion]")) return start();
    loading = true;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/assets/css/invasion.css";
    link.dataset.invasion = "";
    link.onload = () => {
      loading = false;
      start();
    };
    link.onerror = () => {
      loading = false;
      link.remove();
    };
    document.head.append(link);
  }

  // Message -----------------------------------------------------------

  function hideToast() {
    clearTimeout(toastTimer);
    if (toast) toast.remove();
    toast = null;
  }

  function say(text, withLink) {
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "invasion-toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    const box = toast;
    // Texte posé après l'ajout de la zone, sinon il n'est pas annoncé.
    setTimeout(() => {
      box.innerHTML = "<span></span>";
      box.firstChild.textContent = text;
      if (!withLink) return;
      const link = document.createElement("a");
      link.href = i18n.t("/jeux/invaders/", "/en/jeux/invaders/");
      link.textContent = i18n.t("Jouer à Invaders", "Play Invaders");
      box.append(link);
    }, 60);
    clearTimeout(toastTimer);
    if (withLink) toastTimer = setTimeout(expire, 8000);
  }

  // Jamais retiré sous le doigt, la souris ou le focus.
  function expire() {
    if (toast.matches(":hover") || toast.contains(document.activeElement))
      toastTimer = setTimeout(expire, 2000);
    else hideToast();
  }

  // Invasion ----------------------------------------------------------

  function start() {
    hideToast();
    if (calm.matches) {
      say(i18n.t("Alerte invasion !", "Invasion alert!"), true);
      return;
    }
    say(i18n.t("Alerte invasion ! Récupère les lettres.", "Invasion alert! Get the letters back."));

    stage = document.createElement("div");
    stage.className = "invasion";
    stage.setAttribute("aria-hidden", "true");
    stage.style.height = `${root.scrollHeight}px`;
    document.body.append(stage);
    const origin = stage.getBoundingClientRect();
    width = root.clientWidth;
    retreating = false;
    saved = 0;
    letters = copyLetters(origin);
    ships = [...document.querySelectorAll(".home-float.inv")].map((el, i) => copyShip(el, i, origin));
    root.classList.add("invasion-on");

    // Sur téléphone, la mascotte est sous le titre : on remonte pour voir l'attaque.
    const header = document.querySelector(".header");
    const top = header ? header.getBoundingClientRect().bottom : 0;
    const box = title.getBoundingClientRect();
    if (box.top < top || box.bottom > innerHeight)
      window.scrollTo({ top: Math.max(0, box.top + window.pageYOffset - top - 40), behavior: "smooth" });

    startedAt = performance.now();
    ships.forEach((ship, i) => aim(ship, startedAt + i * 260));
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    if (!stage) return;
    cancelAnimationFrame(frame);
    stage.remove();
    stage = null;
    letters = [];
    ships = [];
    root.classList.remove("invasion-on");
  }

  // Une copie par lettre, posée exactement sur l'originale (crénage compris).
  function copyLetters(origin) {
    const list = [];
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const style = getComputedStyle(node.parentElement);
      for (let i = 0; i < node.length; i++) {
        const char = node.data[i];
        if (!char.trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        const el = document.createElement("span");
        el.className = "invasion-letter";
        el.textContent = char;
        el.style.cssText = `left:${r.left - origin.left}px;top:${r.top - origin.top}px;line-height:${r.height}px;color:${style.color};font-family:${style.fontFamily};font-size:${style.fontSize};font-weight:${style.fontWeight};font-stretch:${style.fontStretch};text-transform:${style.textTransform};letter-spacing:${style.letterSpacing}`;
        stage.append(el);
        list.push({
          el,
          x: r.left - origin.left + r.width / 2,
          y: r.top - origin.top + r.height / 2,
          h: r.height,
          dx: 0,
          dy: 0,
          turn: 0,
          free: /[^\s:'’.,]/.test(char),
          fall: null,
        });
      }
    }
    return list;
  }

  function copyShip(source, index, origin) {
    const r = source.getBoundingClientRect();
    const w = source.offsetWidth;
    const h = (w * 8) / 11;
    const el = document.createElement("div");
    el.className = "invasion-ship";
    el.innerHTML = source.innerHTML;
    el.style.cssText = `left:${-w / 2}px;top:${-h / 2}px;width:${w}px;color:${getComputedStyle(source).color}`;
    stage.append(el);
    const ship = {
      el,
      source,
      index,
      h,
      x: r.left + r.width / 2 - origin.left,
      y: r.top + r.height / 2 - origin.top,
      tilt: parseFloat(getComputedStyle(source).rotate) || 0,
      letter: null,
    };
    ship.turn = ship.tilt;
    el.addEventListener("pointerdown", (e) => {
      if (e.button || retreating) return;
      hit(ship);
    });
    return ship;
  }

  // Chrome Android limite la page à 60 images/s, pas les animations du
  // navigateur : chaque trajet est calculé d'avance et lui est confié. tick()
  // garde le compte des positions, et suffit seul sans element.animate.
  function glide(item, t0, ms, pose) {
    if (item.glide) item.glide.cancel();
    item.glide = null;
    if (!pose || !item.el.animate) return;
    const steps = 32;
    const frames = [];
    for (let i = 0; i <= steps; i++) frames.push({ transform: css(pose(i / steps)) });
    item.glide = item.el.animate(frames, { duration: ms, fill: "both" });
    item.glide.startTime = t0;
  }

  const css = (p) => `translate(${p.x}px,${p.y}px) rotate(${p.turn}deg)`;

  function shipPose(ship, t) {
    const p = easeInOut(t);
    const swing = Math.sin(t * Math.PI * 2);
    return {
      x: ship.fromX + (ship.toX - ship.fromX) * p,
      y: ship.fromY + (ship.toY - ship.fromY) * p + (ship.phase === "parade" ? swing * 14 : 0),
      turn:
        ship.phase === "home"
          ? ship.fromTurn + (ship.tilt - ship.fromTurn) * p
          : ship.fromTurn * (1 - p) + swing * (ship.phase === "hit" ? 16 : 5),
    };
  }

  // La lettre pend sous le vaisseau qui la tient.
  const heldPose = (ship, l, p) => ({ x: p.x - l.x, y: p.y + ship.gap - l.y, turn: -p.turn * 1.6 });

  const fallPose = (fall, t) => ({
    x: fall.dx * (1 - easeInOut(t)),
    y: fall.dy * (1 - bounce(t)),
    turn: fall.turn * (1 - t),
  });

  function fly(ship, phase, x, y, ms, now) {
    ship.phase = phase;
    ship.fromX = ship.x;
    ship.fromY = ship.y;
    ship.fromTurn = ship.turn;
    ship.toX = x;
    ship.toY = y;
    ship.t0 = now;
    ship.ms = ms;
    // Le retour vise une place qui bouge : lui seul reste au rythme de la page.
    glide(ship, now, ms, phase === "home" ? null : (t) => shipPose(ship, t));
    if (ship.holding) glide(ship.letter, now, ms, (t) => heldPose(ship, ship.letter, shipPose(ship, t)));
  }

  function aim(ship, now) {
    const free = letters.filter((l) => l.free);
    const letter = free[Math.floor(Math.random() * free.length)];
    if (!letter) return fly(ship, "wait", ship.x, ship.y, 400, now);
    letter.free = false;
    ship.letter = letter;
    ship.gap = ship.h / 2 + letter.h * 0.34;
    fly(ship, "in", letter.x, letter.y - ship.gap, 850, now);
  }

  // Suite du vol : on saisit, on parade avec la lettre, on file derrière l'en-tête.
  function next(ship, now) {
    const seen = window.pageYOffset;
    if (ship.phase === "in") {
      ship.letter.el.classList.add("is-flying");
      ship.holding = true;
      fly(ship, "lift", ship.x, ship.y - 26, 380, now);
    } else if (ship.phase === "lift") {
      const side = 40 + Math.random() * (width - 80);
      const low = Math.min(innerHeight - 180, 420);
      fly(ship, "parade", side, seen + 130 + Math.random() * (low - 130), 1300, now);
    } else if (ship.phase === "parade") {
      fly(ship, "away", ship.x + (ship.x < width / 2 ? 60 : -60), seen - 90, 1200, now);
    } else {
      // Envolé (la lettre reste dehors), touché ou sans cible : au suivant.
      ship.letter = null;
      ship.holding = false;
      aim(ship, now);
    }
  }

  function hit(ship) {
    const now = performance.now();
    const letter = ship.letter;
    if (letter) {
      if (ship.holding) {
        saved++;
        drop(letter, now);
      } else letter.free = true;
    }
    ship.letter = null;
    ship.holding = false;
    fly(ship, "hit", ship.x, ship.y - 34, 420, now);
  }

  function drop(letter, now) {
    const fall = { t0: now, dx: letter.dx, dy: letter.dy, turn: letter.turn };
    letter.fall = fall;
    glide(letter, now, FALL_MS, (t) => fallPose(fall, t));
  }

  function retreat(now) {
    retreating = true;
    let late = 0;
    for (const l of letters) {
      if (l.fall || (!l.dx && !l.dy)) continue;
      drop(l, now + late);
      late += 45;
    }
    for (const ship of ships) {
      ship.letter = null;
      ship.holding = false;
      fly(ship, "home", 0, 0, 1100, now);
    }
  }

  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);
  // Chute puis un seul petit rebond.
  const bounce = (t) => (t < 0.7 ? Math.pow(t / 0.7, 2) : 1 - 0.7 * (t - 0.7) * (1 - t) * 4);

  function tick(now) {
    if (root.clientWidth !== width) return finish(); // téléphone tourné : positions fausses
    if (!retreating && now - startedAt > STEAL_MS) retreat(now);
    const origin = retreating ? stage.getBoundingClientRect() : null;
    let busy = !retreating;

    for (const ship of ships) {
      const t = Math.min(1, Math.max(0, (now - ship.t0) / ship.ms));
      if (ship.phase === "home") {
        // L'original flotte toujours, invisible : on vise sa place du moment.
        const r = ship.source.getBoundingClientRect();
        ship.toX = r.left + r.width / 2 - origin.left;
        ship.toY = r.top + r.height / 2 - origin.top;
        if (t < 1) busy = true;
      }
      const pose = shipPose(ship, t);
      ship.x = pose.x;
      ship.y = pose.y;
      ship.turn = pose.turn;
      ship.el.style.transform = css(pose);
      ship.el.style.opacity = ship.phase === "hit" && t < 0.6 ? 0.45 : 1;
      if (ship.holding) {
        const l = ship.letter;
        move(l, heldPose(ship, l, pose));
      }
      if (t === 1 && ship.phase !== "home") next(ship, now);
    }

    for (const l of letters) {
      if (!l.fall) continue;
      const t = Math.min(1, Math.max(0, (now - l.fall.t0) / FALL_MS));
      move(l, fallPose(l.fall, t));
      if (t < 1) busy = true;
      else {
        l.fall = null;
        glide(l);
        l.free = true;
        l.el.classList.remove("is-flying");
      }
    }

    if (busy) frame = requestAnimationFrame(tick);
    else finish();
  }

  function move(l, pose) {
    l.dx = pose.x;
    l.dy = pose.y;
    l.turn = pose.turn;
    l.el.style.transform = l.dx || l.dy ? css(pose) : "";
  }

  // Texte court : le message tient sur une ligne à 375 px.
  function finish() {
    const n = saved;
    stop();
    say(
      n
        ? i18n.t(
            `${n} lettre${n > 1 ? "s" : ""} récupérée${n > 1 ? "s" : ""} !`,
            `${n} letter${n > 1 ? "s" : ""} rescued!`,
          )
        : i18n.t("Lettres rendues. Ouf !", "Letters returned. Phew!"),
      true,
    );
  }
})();
