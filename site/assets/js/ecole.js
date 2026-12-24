// Entraînement de la page « Apprendre la coinche ». Questions et réponses
// viennent d'ecole.json, écrit par tools/ecole.mjs avec le vrai moteur : aucune
// règle n'est recalculée ici. Non compilé : doit rester lisible par Chrome 70.
(function () {
  const racine = document.getElementById("ecole");
  if (!racine) return;
  const t = (fr, en) => i18n.t(fr, en);
  const source = document.currentScript.src.split("?")[0].replace(/\.js$/, ".json");
  const images = source.replace("js/ecole.json", "images/coinche/cards/");
  const jeu = racine.querySelector("[data-jeu]");
  const avis = racine.querySelector("[data-avis]");
  const bouton = racine.querySelector("[data-bouton]");
  const etape = racine.querySelector("[data-etape]");
  const pions = racine.querySelector("[data-pions]");
  const record = racine.querySelector("[data-record]");

  /* Cartes ---------------------------------------------------------- */
  const RANG = { 7: "7", 8: "8", 9: "9", 10: "10", J: t("Valet", "Jack"), Q: t("Dame", "Queen"), K: t("Roi", "King"), A: t("As", "Ace") };
  const COULEUR = { H: t("cœur", "hearts"), D: t("carreau", "diamonds"), C: t("trèfle", "clubs"), S: t("pique", "spades") };
  const SIGNE = { H: "♥", D: "♦", C: "♣", S: "♠" };
  const couleurDe = (id) => id.slice(-1);
  const rangDe = (id) => id.slice(0, -1);
  const nom = (id) => RANG[rangDe(id)] + t(" de ", " of ") + COULEUR[couleurDe(id)];
  const le = (id) => t(rangDe(id) === "A" ? "l’" : rangDe(id) === "Q" ? "la " : "le ", "the ") + nom(id);
  const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const signe = (c) => `<b class="ec-signe${c === "H" || c === "D" ? " est-rouge" : ""}" aria-hidden="true">${SIGNE[c]}</b>`;
  const image = (id, alt) => `<img src="${images}${id}.webp" alt="${alt || ""}" width="320" height="491" draggable="false" />`;
  const SIEGE = [t("Toi", "You"), t("À droite", "Right"), t("Partenaire", "Partner"), t("À gauche", "Left")];
  const JOUEUR = [t("toi", "you"), t("l’adversaire de droite", "the opponent on the right"), t("ton partenaire", "your partner"), t("l’adversaire de gauche", "the opponent on the left")];

  /* Raisons : une phrase par code d'ecole.json ----------------------- */
  const somme = (q) =>
    q.p.map((id, i) => `${RANG[rangDe(id)]} (${q.v[i]})`).join(" + ") + (q.d ? t(" + 10 de dernier pli", " + 10 for the last trick") : "") + ` = ${q.c[0]}.`;
  const demandee = (q) => COULEUR[couleurDe(q.p[0])];
  const maitre = (q) => le(q.p[q.g]);
  const RAISON = {
    carte: {
      fournir: (q) => t(`Tu as du ${demandee(q)} : tu dois fournir. Hors atout, rien ne t’oblige à jouer plus fort.`, `You have ${demandee(q)}, so you must follow suit. Outside trumps, nothing forces you to play higher.`),
      monter: (q) => t(`L’atout est demandé : tu dois monter, donc battre ${maitre(q)}.`, `Trumps were led: you must go higher, so beat ${maitre(q)}.`),
      "monter-partenaire": (q) => t(`L’atout est demandé : tu dois monter, même sur ${maitre(q)} de ton partenaire.`, `Trumps were led: you must go higher, even over your partner’s ${nom(q.p[q.g])}.`),
      "sous-fournir": (q) => t(`L’atout est demandé et tu n’as rien de plus fort que ${maitre(q)} : tu fournis un atout quand même.`, `Trumps were led and you have nothing stronger than ${maitre(q)}: you still have to play a trump.`),
      couper: (q) => t(`Tu n’as pas de ${demandee(q)} et un adversaire est maître : tu dois couper.`, `You have no ${demandee(q)} and an opponent is winning: you must trump.`),
      surcouper: (q) => t(`Tu n’as pas de ${demandee(q)} et un adversaire a coupé : tu dois surcouper, donc battre ${maitre(q)}.`, `You have no ${demandee(q)} and an opponent has trumped: you must overtrump, so beat ${maitre(q)}.`),
      "sous-couper": (q) => t(`Tu n’as pas de ${demandee(q)} et aucun de tes atouts ne bat ${maitre(q)} : tu dois quand même poser un atout.`, `You have no ${demandee(q)} and no trump that beats ${maitre(q)}: you must still play a trump.`),
      partenaire: (q) => t(`Tu n’as pas de ${demandee(q)}, mais ton partenaire est maître : tu joues ce que tu veux.`, `You have no ${demandee(q)}, but your partner is winning: play whatever you like.`),
      defausse: (q) => t(`Tu n’as ni ${demandee(q)} ni atout : tu joues ce que tu veux.`, `You have neither ${demandee(q)} nor trumps: play whatever you like.`),
    },
    pli: {
      couleur: (q) => t(`Pas d’atout dans ce pli : la plus forte carte de la couleur demandée gagne, ici ${maitre(q)}.`, `No trump in this trick: the strongest card of the suit led wins, here ${maitre(q)}.`),
      defausse: (q) => t(`Pas d’atout dans ce pli, et seule la couleur demandée compte : ${maitre(q)} gagne, même face à une carte plus haute d’une autre couleur.`, `No trump in this trick, and only the suit led counts: ${maitre(q)} wins, even against a higher card from another suit.`),
      coupe: (q) => t(`Un seul atout dans ce pli, et il bat tout le reste : ${maitre(q)}.`, `Only one trump in this trick, and it beats everything else: ${maitre(q)}.`),
      surcoupe: (q) => t(`Plusieurs atouts dans ce pli : le plus fort gagne, ici ${maitre(q)}.`, `Several trumps in this trick: the strongest wins, here ${maitre(q)}.`),
      "atout-demande": (q) => t(`L’atout est demandé : le plus fort gagne, ici ${maitre(q)}. L’ordre à l’atout commence par le Valet, le 9, l’As.`, `Trumps were led: the strongest wins, here ${maitre(q)}. The trump order starts with Jack, 9, Ace.`),
    },
    points: {
      simple: somme,
      "valet-neuf": (q) => t("À l’atout, le Valet vaut 20 et le 9 vaut 14. ", "In trumps, the Jack is worth 20 and the 9 is worth 14. ") + somme(q),
      "faux-atout": (q) => t("Hors atout, le Valet ne vaut que 2 et le 9 ne vaut rien. ", "Outside trumps, the Jack is only worth 2 and the 9 is worth nothing. ") + somme(q),
      dernier: (q) => t("Le dernier pli rapporte 10 points de plus. ", "The last trick brings 10 extra points. ") + somme(q),
    },
    score: {
      reussi: (q) => t(`${q.t} points de plis pour ${q.n} : réussi. Ton équipe marque le montant annoncé, rien de plus.`, `${q.t} points in tricks for ${q.n === 80 ? "an" : "a"} ${q.n} contract: made. Your team scores the amount bid, nothing more.`),
      chute: (q) => t(`${q.t} points de plis pour ${q.n} : chuté. La défense marque 160.`, `${q.t} points in tricks for ${q.n === 80 ? "an" : "a"} ${q.n} contract: failed. The defense scores 160.`),
      "belote-sauve": (q) => t(`${q.t} points de plis + 20 de belote = ${q.t + 20} : réussi. La belote aide à faire le contrat, elle n’ajoute rien au score.`, `${q.t} points in tricks + 20 for the belote = ${q.t + 20}: made. The belote helps you make the contract, it adds nothing to the score.`),
      "belote-perdue": (q) => t(`Sous 81 points de plis, la belote ne compte pas. Avec ${q.t}, c’est chuté : la défense marque 160.`, `Below 81 points in tricks, the belote does not count. With ${q.t}, the contract fails: the defense scores 160.`),
      "belote-insuffisante": (q) => t(`${q.t} points de plis + 20 de belote = ${q.t + 20}, il fallait ${q.n} : chuté. La défense marque 160.`, `${q.t} points in tricks + 20 for the belote = ${q.t + 20}, short of ${q.n}: failed. The defense scores 160.`),
      "quatre-vingts": (q) => t(`Un contrat de 80 demande 82 points de plis. Avec ${q.t}, c’est chuté : la défense marque 160.`, `An 80 contract needs 82 points in tricks. With ${q.t}, it fails: the defense scores 160.`),
      capot: () => t("Huit plis sur huit : le capot est réussi et vaut 250.", "Eight tricks out of eight: the capot is made and worth 250."),
      "capot-chute": () => t("Un seul pli perdu suffit : le capot est chuté. La défense marque 160.", "One lost trick is enough: the capot fails. The defense scores 160."),
    },
  };
  const FOIS = {
    1: () => "",
    2: (n) => t(` Coinché : l’enjeu double, donc ${n}.`, ` Coinched: the stakes double, so ${n}.`),
    4: (n) => t(` Surcoinché : l’enjeu quadruple, donc ${n}.`, ` Surcoinched: the stakes quadruple, so ${n}.`),
  };
  const raison = (exo, q) => RAISON[exo][q.r](q) + (q.k ? FOIS[q.k](Math.abs(q.c[0])) : "");

  /* Meilleur score et série de bonnes réponses, gardés sur l'appareil -- */
  const memoire = { record: 0, serie: 0 };
  try {
    const lu = JSON.parse(localStorage.getItem("scepi-ecole")) || {};
    memoire.record = Math.min(10, Math.max(0, Math.floor(Number(lu.record)) || 0));
    memoire.serie = Math.max(0, Math.floor(Number(lu.serie)) || 0);
  } catch (e) {}
  function garder() {
    try {
      localStorage.setItem("scepi-ecole", JSON.stringify(memoire));
    } catch (e) {}
    record.innerHTML = `${t("D’affilée", "Streak")} <b>${memoire.serie}</b><span> · ${t("Record", "Best")} <b>${memoire.record}/10</b></span>`;
  }

  /* Série de dix ---------------------------------------------------- */
  const PLAN = ["carte", "pli", "carte", "points", "score", "carte", "pli", "points", "carte", "score"];
  let banque = null;
  let questions = [];
  let rang = 0;
  let bonnes = 0;
  let resultats = [];
  let suite = null; // ce que fait le bouton de la barre

  function melanger(liste) {
    const a = liste.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const x = a[i];
      a[i] = a[j];
      a[j] = x;
    }
    return a;
  }

  // Au hasard, sans deux fois la même raison dans une série.
  function composer() {
    const pioche = {};
    const vues = {};
    return PLAN.map((exo) => {
      pioche[exo] = pioche[exo] || melanger(banque[exo]);
      const q = pioche[exo].find((x) => !vues[exo + x.r]);
      vues[exo + q.r] = true;
      return { exo, q: Object.assign({}, q, { p: q.p ? q.p.split(" ") : [] }) };
    });
  }

  function commencer(focus) {
    questions = composer();
    rang = 0;
    bonnes = 0;
    resultats = [];
    poser(focus);
  }

  function avancement() {
    etape.textContent = rang < 10 ? t(`Question ${rang + 1} sur 10`, `Question ${rang + 1} of 10`) : t("Série terminée", "Series complete");
    pions.innerHTML = PLAN.map((_, i) => {
      const r = resultats[i];
      return `<li class="${r === undefined ? (i === rang ? "est-courant" : "") : r ? "est-juste" : "est-faux"}">${r === undefined ? "" : r ? "✓" : "✕"}</li>`;
    }).join("");
  }

  function barre(texte, libelle, action) {
    avis.innerHTML = texte;
    bouton.hidden = !libelle;
    bouton.parentNode.classList.toggle("est-vide", !libelle);
    if (libelle) bouton.textContent = libelle;
    suite = action || null;
  }
  // Double clic : le second tomberait sur l'écran suivant, à peine affiché.
  racine.addEventListener(
    "click",
    (e) => {
      if (e.detail < 2) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  bouton.addEventListener("click", () => suite && suite());

  /* Affichage des questions ------------------------------------------ */
  const TITRE = {
    carte: [t("Quelles cartes peux-tu jouer ?", "Which cards can you play?"), t("Il y en a souvent plusieurs : touche-les toutes, puis valide.", "There are often several: tap them all, then check.")],
    pli: [t("Qui remporte le pli ?", "Who wins the trick?"), t("Touche la carte gagnante.", "Tap the winning card.")],
    points: [t("Combien vaut ce pli ?", "How much is this trick worth?"), t("Additionne les quatre cartes.", "Add up the four cards.")],
    score: [t("Combien ça rapporte ?", "What does it score?"), t("Ton équipe a pris. La donne est finie.", "Your team took the contract. The deal is over.")],
  };

  // Le pli autour de la table ; `entame` : siège de la première carte.
  function tapis(q, entame, cliquable) {
    const places = [0, 1, 2, 3].map((siege) => {
      const i = (siege - entame + 4) % 4;
      const id = q.p[i];
      const etiquette = `<span class="ec-place">${SIEGE[siege]}${i === 0 ? `<em>${t("entame", "leads")}</em>` : id || !siege ? "" : `<em>${t("après toi", "after you")}</em>`}</span>`;
      if (!id) return `<li class="ec-s${siege}"><span class="ec-carte est-vide" aria-hidden="true">${siege ? "" : "?"}</span>${etiquette}</li>`;
      const dit = nom(id) + t(rangDe(id) === "Q" ? ", jouée par " : ", joué par ", ", played by ") + JOUEUR[siege] + (i === 0 ? t(", première carte du pli", ", first card of the trick") : "");
      const corps = cliquable
        ? `<button type="button" class="ec-carte" data-i="${i}" aria-label="${dit}">${image(id)}<i class="ec-marque" aria-hidden="true"></i></button>`
        : `<span class="ec-carte">${image(id, dit)}</span>`;
      return `<li class="ec-s${siege}" style="--n:${i}">${corps}${etiquette}</li>`;
    });
    return `<ul class="ec-pli" role="list">${places.join("")}</ul>`;
  }

  function choix(q, libelle) {
    return `<div class="ec-choix">${melanger(q.c)
      .map((c) => `<button type="button" data-c="${c}">${libelle(c)}<i class="ec-marque" aria-hidden="true"></i></button>`)
      .join("")}</div>`;
  }

  const VUE = {
    carte(q) {
      const main = q.m.split(" ");
      return (
        tapis(q, 4 - q.p.length, false) +
        `<ul class="ec-main" role="list" aria-label="${t("Ta main", "Your hand")}" data-n="${main.length}">${main
          .map((id, i) => `<li style="--n:${i + 3};--k:${i - (main.length - 1) / 2}"><button type="button" class="ec-carte" data-id="${id}" aria-pressed="false" aria-label="${nom(id)}">${image(id)}<i class="ec-marque" aria-hidden="true"></i></button></li>`)
          .join("")}</ul>`
      );
    },
    pli: (q) => tapis(q, q.e, true),
    points: (q) =>
      `<ul class="ec-ramasse" role="list">${q.p
        .map((id, i) => `<li style="--n:${i};--k:${i - 1.5}"><span class="ec-carte">${image(id, nom(id))}</span></li>`)
        .join("")}</ul>` +
      (q.d ? `<p class="ec-note">${t("C’est le dernier pli de la donne.", "This is the last trick of the deal.")}</p>` : "") +
      choix(q, (c) => `<b>${c}</b> points`),
    score: (q) =>
      `<dl class="ec-fiche"><div><dt>${t("Contrat", "Contract")}</dt><dd><b>${q.n === 250 ? "Capot, 250" : q.n}</b> ${signe(q.a)}<span class="visually-hidden">${COULEUR[q.a]}</span></dd></div>` +
      `<div><dt>${t("Enjeu", "Stakes")}</dt><dd>${{ 1: t("Normal", "Normal"), 2: t("Coinché", "Coinched"), 4: t("Surcoinché", "Surcoinched") }[q.k]}</dd></div>` +
      `<div><dt>${t("Plis de ton équipe", "Your team’s tricks")}</dt><dd>${q.n === 250 ? t(`<b>${q.t}</b> sur 8`, `<b>${q.t}</b> out of 8`) : `<b>${q.t}</b> points`}</dd></div>` +
      `<div><dt>Belote</dt><dd>${q.b ? t("Oui, dans ton équipe", "Yes, in your team") : t("Non", "No")}</dd></div></dl>` +
      choix(q, (c) => `<b>+${Math.abs(c)}</b> ${c > 0 ? t("pour ton équipe", "for your team") : t("pour la défense", "for the defense")}`),
  };

  // Le tapis revient en haut de l'écran s'il en est sorti.
  function recadrer() {
    const y = racine.getBoundingClientRect().top;
    if (y < 0 || y > window.innerHeight / 3) racine.scrollIntoView();
  }

  function poser(focus) {
    const { exo, q } = questions[rang];
    const atout = exo === "score" ? "" : `<p class="ec-atout">${t("Atout", "Trump")} ${signe(q.a)} <span>${maj(COULEUR[q.a])}</span></p>`;
    jeu.className = `ec-jeu est-${exo}`;
    jeu.innerHTML = `<div class="ec-tete"><div><h3 tabindex="-1">${TITRE[exo][0]}</h3><p>${TITRE[exo][1]}</p></div>${atout}</div>${VUE[exo](q)}`;
    racine.classList.remove("est-fini");
    avancement();
    barre("", exo === "carte" && t("Valider", "Check"), () => validerMain(q));
    if (focus) {
      jeu.querySelector("h3").focus({ preventScroll: true });
      recadrer();
    }
    // Cartes de la question suivante, prêtes avant d'être distribuées.
    const apres = questions[rang + 1];
    if (apres) apres.q.p.concat(apres.q.m ? apres.q.m.split(" ") : []).forEach((id) => (new Image().src = `${images}${id}.webp`));
  }

  jeu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || jeu.classList.contains("est-corrige")) return;
    const { exo, q } = questions[rang];
    if (exo === "carte") {
      b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      const n = jeu.querySelectorAll('[aria-pressed="true"]').length;
      avis.textContent = "";
      bouton.textContent = n ? t(`Valider ${n} carte${n > 1 ? "s" : ""}`, `Check ${n} card${n > 1 ? "s" : ""}`) : t("Valider", "Check");
    } else {
      const bon = exo === "pli" ? String(q.g) : String(q.c[0]);
      const donne = exo === "pli" ? b.dataset.i : b.dataset.c;
      jeu.querySelectorAll(".ec-pli button, .ec-choix button").forEach((x) => {
        const v = exo === "pli" ? x.dataset.i : x.dataset.c;
        if (v === bon) marquer(x, "juste", t("bonne réponse", "right answer"));
        else if (x === b) marquer(x, "faux", t("ta réponse, fausse", "your answer, wrong"));
      });
      corriger(donne === bon, raison(exo, q));
    }
  });

  function marquer(b, etat, dit) {
    b.classList.add(`est-${etat}`);
    b.querySelector(".ec-marque").textContent = { juste: "✓", faux: "✕", oubliee: "!" }[etat];
    b.setAttribute("aria-label", `${b.getAttribute("aria-label") || b.textContent.replace(/[✓✕!]$/, "")}, ${dit}`);
  }

  function validerMain(q) {
    const cartes = Array.from(jeu.querySelectorAll(".ec-main button"));
    if (!cartes.some((b) => b.getAttribute("aria-pressed") === "true")) {
      avis.textContent = t("Choisis au moins une carte.", "Pick at least one card.");
      return;
    }
    const permises = q.o.split(" ");
    const prises = cartes.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.id);
    // Que des cartes permises, mais pas toutes : ce n'est pas faux, on laisse compléter.
    if (prises.length < permises.length && prises.every((id) => permises.indexOf(id) >= 0)) {
      avis.innerHTML = `<strong class="est-juste">${t("✓ Permis,", "✓ Legal,")}</strong> ${t("mais tu peux aussi jouer autre chose. Ajoute les cartes qui manquent.", "but you could play something else too. Add the missing cards.")}`;
      return;
    }
    const oubliees = [];
    const interdites = [];
    cartes.forEach((b) => {
      const id = b.dataset.id;
      const prise = b.getAttribute("aria-pressed") === "true";
      if (permises.indexOf(id) >= 0) {
        marquer(b, prise ? "juste" : "oubliee", prise ? t("permise", "legal") : t("permise, oubliée", "legal, missed"));
        if (!prise) oubliees.push(nom(id));
      } else if (prise) {
        marquer(b, "faux", t("interdite", "not legal"));
        interdites.push(nom(id));
      }
    });
    const detail =
      (interdites.length ? `<span class="ec-detail">✕ ${t("Interdit :", "Not legal:")} ${interdites.join(", ")}.</span>` : "") +
      (oubliees.length ? `<span class="ec-detail">! ${t("Permis aussi :", "Also legal:")} ${oubliees.join(", ")}.</span>` : "");
    corriger(!detail, raison("carte", q) + detail);
  }

  function corriger(juste, texte) {
    resultats[rang] = juste;
    if (juste) bonnes++;
    memoire.serie = juste ? memoire.serie + 1 : 0;
    garder();
    avancement();
    jeu.classList.add("est-corrige");
    jeu.querySelectorAll("button").forEach((b) => b.setAttribute("aria-disabled", "true"));
    const fini = rang === 9;
    barre(
      `<strong class="${juste ? "est-juste" : "est-faux"}">${juste ? t("✓ Bien vu.", "✓ Well played.") : t("✕ Raté.", "✕ Not quite.")}</strong> ${texte}`,
      fini ? t("Voir mon score", "See my score") : t("Question suivante", "Next question"),
      () => {
        rang++;
        if (fini) terminer();
        else poser(true);
      },
    );
    bouton.focus({ preventScroll: true });
    bouton.parentNode.scrollIntoView({ block: "nearest" });
  }

  /* Fin de série ----------------------------------------------------- */
  const PALIERS = [
    [10, "JS", t("Valet d’atout", "Jack of trumps"), t("Rien ne te bat. Même ton partenaire va finir par l’admettre.", "Nothing beats you. Even your partner will have to admit it.")],
    [8, "9S", t("9 d’atout", "9 of trumps"), t("Juste derrière le Valet. Ceux qui te prennent pour un petit 9 vont avoir une surprise.", "Right behind the Jack. Anyone who takes you for a small 9 is in for a surprise.")],
    [6, "10H", t("10 bien gardé", "Well-guarded 10"), t("Du solide. Encore un pli ou deux et tu fais peur aux bots.", "Solid. One or two more tricks and the bots start to worry.")],
    [3, "QH", t("Dame sans son Roi", "Queen without her King"), t("Il manque un petit quelque chose pour annoncer belote. Le tableau des cartes est juste en dessous.", "Something is missing before you can call belote. The card table is just below.")],
    [0, "7D", t("7 de carreau", "7 of diamonds"), t("Zéro point, mais toujours là quand il faut fournir. Relis les règles et retente ta chance.", "Worth zero points, but always there to follow suit. Read the rules again and have another go.")],
  ];
  const REVOIR = {
    carte: ["#jouer", t("Quelle carte jouer", "Which card to play")],
    pli: ["#valeurs", t("L’ordre des cartes", "The order of the cards")],
    points: ["#valeurs", t("Les points des cartes", "Card points")],
    score: ["#score", t("Le score", "Scoring")],
  };

  function terminer() {
    const palier = PALIERS.find((p) => bonnes >= p[0]);
    const battu = bonnes > memoire.record;
    if (battu) memoire.record = bonnes;
    garder();
    avancement();
    const rates = PLAN.filter((exo, i) => !resultats[i] && PLAN.findIndex((x, j) => x === exo && !resultats[j]) === i);
    jeu.className = "ec-jeu est-bilan";
    jeu.innerHTML =
      `<span class="ec-carte">${image(palier[1])}</span><div><p class="ec-note10"><b>${bonnes}</b>/10${battu ? ` <span>${t("Nouveau record", "New best")}</span>` : ""}</p>` +
      `<h3 tabindex="-1">${palier[2]}</h3><p>${palier[3]}</p>` +
      (rates.length ? `<p class="ec-revoir">${t("À revoir :", "Worth another look:")} ${rates.map((x) => `<a href="${REVOIR[x][0]}">${REVOIR[x][1]}</a>`).join(", ")}.</p>` : "") +
      "</div>";
    racine.classList.add("est-fini");
    barre("", t("Rejouer", "Play again"), () => commencer(true));
    jeu.querySelector("h3").focus({ preventScroll: true });
    recadrer();
  }

  garder();
  fetch(source)
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((donnees) => {
      banque = donnees;
      commencer(false);
    })
    .catch(() => {
      jeu.innerHTML = `<p class="ec-attente">${t("Les questions n’ont pas pu être chargées. Vérifie ta connexion, puis recharge la page.", "The questions could not be loaded. Check your connection, then reload the page.")}</p>`;
    });
})();
