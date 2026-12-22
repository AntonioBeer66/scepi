// « Qui commence ? » : chacun pose un doigt, l'écran tire au sort.
// Pas compilé par Vite : doit se lire tel quel sur Chrome 70 (ni ?. ni ??).
(function (racine) {
  // Entier de 0 à n-1. Les valeurs au-delà du dernier multiple de n sont
  // rejetées, sinon les premiers joueurs sortiraient un peu plus souvent.
  function hasard(n) {
    const limite = Math.floor(4294967296 / n) * n;
    const x = new Uint32Array(1);
    do racine.crypto.getRandomValues(x);
    while (x[0] >= limite);
    return x[0] % n;
  }

  function possible(n, mode) {
    return mode === "equipes" ? n >= 4 && n % 2 === 0 : n >= 2;
  }

  // Mélange de Fisher-Yates, dont on lit le gagnant, les équipes ou l'ordre.
  // rand(n) rend un entier de 0 à n-1. Rend null si le nombre ne convient pas.
  function tirage(ids, mode, rand) {
    if (!possible(ids.length, mode)) return null;
    const ordre = ids.slice();
    for (let i = ordre.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      const x = ordre[i];
      ordre[i] = ordre[j];
      ordre[j] = x;
    }
    if (mode === "un") return { gagnant: ordre[0] };
    if (mode === "ordre") return { ordre: ordre };
    return { equipes: [ordre.slice(0, ordre.length / 2), ordre.slice(ordre.length / 2)] };
  }

  racine.QuiCommence = { tirage: tirage, hasard: hasard, possible: possible };
  if (typeof document === "undefined") return; // test sous Node

  const t = (fr, en) => i18n.t(fr, en);
  const $ = (id) => document.getElementById("qc-" + id);
  const scene = $("scene");
  const zone = $("zone");
  const anneaux = $("anneaux");
  const or = $("or");
  const message = $("message");
  const resultat = $("resultat");
  const MAX = 20;
  const COMPTE = 2500; // aussi la durée de qc-trace dans qui-commence.css
  const tactile = navigator.maxTouchPoints > 0 || "ontouchstart" in window;

  /* Formes : [sommets, rotation, creux des étoiles, taille] ------------- */
  const FORMES = [
    [48, 0, 0, 50],
    [4, 0, 0, 58],
    [3, 0, 0, 62],
    [4, 45, 0, 62],
    [5, 0, 0.55, 62],
    [6, 0, 0, 54],
    [4, 0, 0.5, 64],
    [5, 0, 0, 55],
    [8, 0, 0.76, 58],
    [6, 0, 0.6, 60],
  ];
  const COULEURS = ["#a98bff", "#ff6b6b", "#6bc5ff", "#ff9f5a", "#ff8bd1", "#f7f4fc", "#7d8cff", "#ffc2b0", "#8be9ff", "#d9c8ff"];
  function trace(n) {
    const f = FORMES[n % FORMES.length];
    const pas = f[2] ? 2 : 1;
    const points = [];
    for (let i = 0; i < f[0] * pas; i++) {
      const a = ((i * 360) / (f[0] * pas) + f[1] - 90) * (Math.PI / 180);
      const r = i % pas ? f[3] * f[2] : f[3];
      points.push((r * Math.cos(a)).toFixed(1) + " " + (r * Math.sin(a)).toFixed(1));
    }
    return "M" + points.join("L") + "Z";
  }
  function dessin(n) {
    const d = trace(n);
    // Tracé fixe tiré des tables ci-dessus : aucun texte de joueur ici.
    return '<svg viewBox="-72 -72 144 144"><path class="qc-forme" d="' + d + '"/><path class="qc-trace" pathLength="1" d="' + d + '"/></svg>';
  }
  function creer(classe, texte) {
    const el = document.createElement("span");
    el.className = classe;
    el.textContent = texte;
    return el;
  }
  function anneau(n, nom) {
    const el = document.createElement("div");
    el.className = "qc-doigt";
    el.style.setProperty("--ton", COULEURS[n % COULEURS.length]);
    el.innerHTML = '<div class="qc-corps">' + dessin(n) + "</div>";
    el.appendChild(creer("qc-badge", n + 1));
    if (nom) el.appendChild(creer("qc-nom", nom));
    anneaux.appendChild(el);
    return el;
  }
  $("fantomes").innerHTML = [0, 1, 2, 3, 4].map((n) => "<div>" + dessin(n) + "</div>").join("");

  /* Tour en cours ------------------------------------------------------- */
  let phase = "attente"; // puis "compte", puis "resultat"
  let minuteur = 0;
  let touches = []; // doigts posés sur la zone au dernier événement
  let tenus = null; // doigts du tirage encore posés ; null : tirage de la liste
  const doigts = new Map(); // identifiant du toucher -> { el, n }

  const mode = () => document.querySelector("[name=qc-mode]:checked").value;
  function dire(texte) {
    message.textContent = texte;
  }
  function phaseEst(p) {
    phase = p;
    zone.dataset.phase = p;
  }
  function manque(n, m) {
    if (possible(n, m)) return "";
    if (m === "equipes")
      return t("Nombre pair, 4 au moins.", "Even number, 4 at least.");
    return t("Encore un doigt\u00a0!", "One more finger!");
  }

  function vider() {
    clearTimeout(minuteur);
    minuteur = 0;
    tenus = null;
    doigts.clear();
    anneaux.textContent = "";
    or.hidden = true;
    zone.classList.remove("est-or");
    zone.classList.remove("est-liste");
    relancer();
  }

  function relancer() {
    clearTimeout(minuteur);
    phaseEst("attente");
    zone.classList.toggle("est-vide", !doigts.size);
    if (!doigts.size)
      return dire(
        tactile
          ? t("Posez tous un doigt ici", "Everyone, put a finger here")
          : t("Ici, c’est pour les écrans tactiles. Sans écran tactile, passe par la liste.", "This area is for touch screens. No touch screen? Use the list."),
      );
    const non = manque(doigts.size, mode());
    if (non) return dire(non);
    void zone.offsetWidth; // relance l'animation du tracé
    phaseEst("compte");
    compter(3);
  }
  function compter(k) {
    if (!k) return reveler();
    dire(t("Ne bougez plus… ", "Hold still… ") + k);
    minuteur = setTimeout(compter, COMPTE / 3, k - 1);
  }

  function reveler() {
    const res = tirage(Array.from(doigts.keys()), mode(), hasard);
    tenus = new Set(doigts.keys());
    minuteur = 0;
    montrer(res, (id) => doigts.get(id).el, (id) => t("Le n°\u00a0", "Number ") + (doigts.get(id).n + 1));
    // Avant le premier toucher terminé, Chrome refuse de vibrer et l'écrit en erreur.
    const actif = navigator.userActivation;
    if (navigator.vibrate && (!actif || actif.hasBeenActive)) navigator.vibrate([60, 60, 140]);
  }

  function rang(i) {
    if (!i18n.en) return i ? i + 1 + "e" : "1er";
    const n = i + 1;
    return n + ((n < 11 || n > 13) && ["", "st", "nd", "rd"][n % 10] ? ["", "st", "nd", "rd"][n % 10] : "th");
  }

  // el(id) : l'anneau ; nom(id) : le texte qui désigne le joueur.
  function montrer(res, el, nom) {
    phaseEst("resultat");
    zone.classList.remove("est-vide");
    const marquer = (id, classe, badge) => {
      el(id).classList.add(classe);
      if (badge) el(id).querySelector(".qc-badge").textContent = badge;
    };
    if (res.equipes) {
      res.equipes.forEach((ids, i) => ids.forEach((id) => marquer(id, i ? "est-b" : "est-a", i ? "B" : "A")));
      dire(t("A en or, B en lilas", "A in gold, B in lilac"));
    } else if (res.ordre) {
      res.ordre.forEach((id, i) => {
        marquer(id, i ? "est-rang" : "est-premier", rang(i));
        el(id).style.setProperty("--attente", i * 90 + "ms");
      });
      dire(nom(res.ordre[0]) + t(" commence", " goes first"));
    } else {
      const g = el(res.gagnant);
      g.classList.add("est-gagnant");
      or.style.left = g.style.left;
      or.style.top = g.style.top;
      or.hidden = false;
      couvrir();
      zone.classList.add("est-or");
      dire(nom(res.gagnant) + t(" commence\u00a0!", " goes first!"));
    }
  }
  // Disque assez grand pour couvrir la zone d'où qu'il parte.
  function couvrir() {
    const r = zone.getBoundingClientRect();
    or.style.width = or.style.height = 2 * Math.ceil(Math.sqrt(r.width * r.width + r.height * r.height)) + "px";
  }

  /* Doigts --------------------------------------------------------------- */
  // targetTouches fait foi : un doigt levé ou annulé (appel, geste du
  // système) n'y est plus, quel que soit l'événement reçu.
  function suivre(e) {
    if (e.cancelable) e.preventDefault();
    touches = Array.from(e.targetTouches);
    if (phase !== "resultat") return poser();
    if (!tenus) {
      vider();
      return poser();
    }
    tenus.forEach((id) => {
      if (!touches.some((x) => x.identifier === id)) tenus.delete(id);
    });
    // Le résultat reste jusqu'à 1,5 s après le dernier doigt levé ; un doigt
    // déjà reposé entre-temps compte pour le tour suivant.
    if (!tenus.size && !minuteur)
      minuteur = setTimeout(() => {
        vider();
        poser();
      }, 1500);
  }
  function poser() {
    const r = zone.getBoundingClientRect();
    let change = false;
    doigts.forEach((d, id) => {
      if (touches.some((x) => x.identifier === id)) return;
      d.el.remove();
      doigts.delete(id);
      change = true;
    });
    touches.forEach((x) => {
      let d = doigts.get(x.identifier);
      if (!d) {
        const pris = Array.from(doigts.values(), (v) => v.n);
        let n = 0;
        while (pris.indexOf(n) >= 0) n++;
        d = { el: anneau(n), n: n };
        doigts.set(x.identifier, d);
        change = true;
      }
      const haut = x.clientY - r.top;
      const gauche = x.clientX - r.left;
      d.el.style.left = gauche + "px";
      d.el.style.top = haut + "px";
      // Pastille en haut à droite du doigt, retournée près du message ou du bord.
      d.el.classList.toggle("est-haut", haut < 125);
      d.el.classList.toggle("est-bord", gauche > r.width - 90);
    });
    if (change) relancer();
  }
  ["touchstart", "touchmove", "touchend", "touchcancel"].forEach((nom) => zone.addEventListener(nom, suivre, { passive: false }));
  zone.addEventListener("contextmenu", (e) => e.preventDefault());
  zone.addEventListener("mousedown", (e) => {
    e.preventDefault();
    if (phase === "resultat") return;
    dire(t("Une souris, c’est un seul doigt\u00a0: passe par la liste «\u00a0Sans les doigts\u00a0».", "A mouse is only one finger: use the “Without fingers” list."));
    $("liste").classList.remove("est-montre");
    void zone.offsetWidth;
    $("liste").classList.add("est-montre");
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden || !doigts.size) return;
    touches = [];
    vider();
  });
  window.addEventListener("resize", couvrir);

  /* Liste ---------------------------------------------------------------- */
  const noms = $("noms");
  let nombre = 4;
  const lus = () => noms.value.split("\n").map((s) => s.trim()).filter(Boolean);
  function afficherNombre() {
    $("nombre").textContent = nombre;
    $("moins").disabled = nombre <= Math.max(2, lus().length);
    $("plus").disabled = nombre >= MAX;
  }
  noms.addEventListener("input", () => {
    nombre = Math.min(MAX, Math.max(nombre, lus().length));
    afficherNombre();
  });
  $("moins").addEventListener("click", () => {
    nombre--;
    afficherNombre();
  });
  $("plus").addEventListener("click", () => {
    nombre++;
    afficherNombre();
  });

  function ecrire(texte, classe) {
    const p = document.createElement("p");
    p.className = classe || "";
    p.textContent = texte;
    resultat.appendChild(p);
    return p;
  }
  function liste(balise, titre, joueurs) {
    if (titre) ecrire(titre, "qc-equipe");
    const l = document.createElement(balise);
    joueurs.forEach((j) => {
      const li = document.createElement("li");
      li.textContent = j;
      l.appendChild(li);
    });
    resultat.appendChild(l);
  }
  $("tirer").addEventListener("click", () => {
    const m = mode();
    const saisis = lus();
    resultat.textContent = "";
    if (saisis.length > MAX) return ecrire(t("Vingt prénoms au plus\u00a0: enlèves-en.", "Twenty names at most: remove a few."));
    if (!possible(nombre, m)) return ecrire(manque(nombre, m));
    const joueurs = [];
    for (let i = 0; i < nombre; i++) joueurs.push(saisis[i] || t("Joueur ", "Player ") + (i + 1));
    const res = tirage(joueurs.map((_, i) => i), m, hasard);
    const nom = (i) => joueurs[i];
    if (res.equipes) {
      liste("ul", t("Équipe A", "Team A"), res.equipes[0].map(nom));
      liste("ul", t("Équipe B", "Team B"), res.equipes[1].map(nom));
    } else if (res.ordre) liste("ol", "", res.ordre.map(nom));
    else ecrire(nom(res.gagnant) + t(" commence\u00a0!", " goes first!"), "qc-gagnant");
    if (doigts.size) return; // des doigts sont posés : leur tour continue

    // Le même tirage, dessiné dans la zone.
    vider();
    zone.classList.add("est-liste");
    const r = zone.getBoundingClientRect();
    const haut = 0.24; // place du message
    const h = r.height * (1 - haut - 0.03);
    const cols = Math.min(nombre, Math.max(1, Math.round(Math.sqrt((nombre * r.width) / h))));
    const rangs = Math.ceil(nombre / cols);
    const els = joueurs.map((j, i) => {
      const el = anneau(i, j);
      const ligne = Math.floor(i / cols);
      const dansLigne = ligne === rangs - 1 ? nombre - cols * (rangs - 1) : cols;
      el.style.left = (((i % cols) + 0.5) / dansLigne) * 100 + "%";
      el.style.top = (haut + ((ligne + 0.42) / rangs) * (1 - haut - 0.03)) * 100 + "%";
      el.style.setProperty("--taille", Math.min(150, (r.width / cols) * 0.86, (h / rangs) * 0.72) + "px");
      el.style.setProperty("--case", r.width / cols - 6 + "px");
      return el;
    });
    montrer(res, (i) => els[i], nom);
  });

  /* Mode, plein écran ---------------------------------------------------- */
  const modeListe = $("mode-liste");
  function modeChange() {
    modeListe.value = mode();
    resultat.textContent = "";
    if (phase !== "resultat") relancer();
    else if (!tenus) vider();
  }
  document.querySelectorAll("[name=qc-mode]").forEach((r) => r.addEventListener("change", modeChange));
  modeListe.addEventListener("change", () => {
    document.querySelector('[name=qc-mode][value="' + modeListe.value + '"]').checked = true;
    modeChange();
  });

  const plein = $("plein");
  const enPlein = () => document.fullscreenElement || document.webkitFullscreenElement;
  // iPhone et WebView sans plein écran : la zone se pose par-dessus la page.
  function parDessus(oui) {
    scene.classList.toggle("est-dessus", oui);
    document.documentElement.classList.toggle("qc-fige", oui);
    document.querySelectorAll(".header, .footer, .qc-page > .page-intro, .qc-liste").forEach((el) => (el.inert = oui));
    etatPlein();
  }
  function etatPlein() {
    const oui = !!enPlein() || scene.classList.contains("est-dessus");
    scene.classList.toggle("est-plein", oui);
    plein.setAttribute("aria-label", oui ? t("Quitter le plein écran", "Exit full screen") : t("Plein écran", "Full screen"));
    couvrir();
  }
  plein.addEventListener("click", () => {
    if (scene.classList.contains("est-dessus")) return parDessus(false);
    if (enPlein()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    const demander = scene.requestFullscreen || scene.webkitRequestFullscreen;
    if (!demander || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return parDessus(true);
    const p = demander.call(scene);
    if (p && p.catch) p.catch(() => parDessus(true));
  });
  document.addEventListener("fullscreenchange", etatPlein);
  document.addEventListener("webkitfullscreenchange", etatPlein);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && scene.classList.contains("est-dessus")) parDessus(false);
  });

  noms.dispatchEvent(new Event("input")); // champs remis par le navigateur au retour
  modeChange();
})(this);
