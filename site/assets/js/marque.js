// Feuille de marque : compte une partie de coinche jouée avec de vraies cartes
// (jeux/coinche/marque/). Fichier servi tel quel : pas de « ?. » ni de « ?? »
// (WebView d'avant Chrome 80). Les règles sont celles du moteur
// (src/coinche/engine.js) ; tests/marque.test.js compare les deux.
var Marque = (function () {
  var PLIS = { capot: 250, capotb: 270, generale: 250, generaleb: 270 }; // contrats jugés aux plis
  var CIBLES = [500, 1000, 1010, 2000];
  var CHUTE = 160;

  function valeur(contrat) {
    return PLIS[contrat] || contrat;
  }
  // Points de plis à atteindre pour un contrat chiffré.
  function seuil(contrat, belote) {
    var s = contrat === 80 ? 82 : contrat;
    return belote ? Math.max(81, s - 20) : s;
  }
  // plis : ceux de l'équipe (capot) ou du preneur seul (générale).
  function reussi(contrat, points, belote, plis) {
    if (PLIS[contrat]) return plis === 8 && (belote || contrat.slice(-1) !== "b");
    return points >= seuil(contrat, belote);
  }
  // Une donne : { p: équipe qui a pris, c: contrat, a: atout ("" si non noté),
  // m: 1, 2 ou 4, r: réussi }. Une seule équipe marque.
  function gain(d) {
    var points = (d.r ? valeur(d.c) : CHUTE) * d.m;
    return (d.r ? d.p : 1 - d.p) === 0 ? [points, 0] : [0, points];
  }
  // Comme sur le site, la partie s'arrête à la première donne où une équipe
  // atteint la cible : ce qui suit (après une correction) n'est pas compté.
  function totaux(donnes, cible) {
    var scores = [0, 0];
    var cumuls = [];
    var gagnant = -1;
    for (var i = 0; i < donnes.length && gagnant < 0; i++) {
      var g = gain(donnes[i]);
      scores = [scores[0] + g[0], scores[1] + g[1]];
      cumuls.push(scores);
      if (Math.max(scores[0], scores[1]) >= cible) gagnant = scores[0] > scores[1] ? 0 : 1;
    }
    return { scores: scores, cumuls: cumuls, gagnant: gagnant };
  }
  // Places dans l'ordre 0 bas, 1 droite, 2 haut, 3 gauche ; 0 et 2 font équipe.
  function donneur(etat) {
    return (((etat.premier + etat.sens * etat.donnes.length) % 4) + 4) % 4;
  }

  function nouvelle() {
    return { noms: ["", ""], cible: 1010, premier: 0, sens: 1, donnes: [] };
  }
  function donneValide(d) {
    return (
      !!d &&
      (d.p === 0 || d.p === 1) &&
      (typeof d.c === "string" ? PLIS.hasOwnProperty(d.c) : d.c >= 80 && d.c <= 160 && d.c % 10 === 0) &&
      ["", "S", "H", "D", "C"].indexOf(d.a) >= 0 &&
      [1, 2, 4].indexOf(d.m) >= 0 &&
      typeof d.r === "boolean"
    );
  }
  // Relit ce que le navigateur a gardé : tout ce qui est abîmé est remplacé.
  function lire(texte) {
    var etat = nouvelle();
    var lu;
    try {
      lu = JSON.parse(texte);
    } catch (e) {}
    if (!lu || typeof lu !== "object") return etat;
    if (Array.isArray(lu.noms))
      etat.noms = [0, 1].map(function (i) {
        return typeof lu.noms[i] === "string" ? lu.noms[i].slice(0, 14) : "";
      });
    if (CIBLES.indexOf(lu.cible) >= 0) etat.cible = lu.cible;
    if ([0, 1, 2, 3].indexOf(lu.premier) >= 0) etat.premier = lu.premier;
    if (lu.sens === -1) etat.sens = -1;
    if (Array.isArray(lu.donnes)) etat.donnes = lu.donnes.filter(donneValide);
    return etat;
  }

  return { valeur: valeur, seuil: seuil, reussi: reussi, gain: gain, totaux: totaux, donneur: donneur, nouvelle: nouvelle, lire: lire };
})();

if (typeof document !== "undefined") (function () {
  var CLE = "scepi-marque";
  var t = function (fr, en) { return i18n.t(fr, en); };
  var $ = function (id) { return document.getElementById(id); };
  var LANGUE = i18n.en ? "en-GB" : "fr-FR";
  var nb = function (n) { return n.toLocaleString(LANGUE); };
  var ATOUTS = { S: "♠\uFE0E", H: "♥\uFE0E", D: "♦\uFE0E", C: "♣\uFE0E" };
  var ATOUTS_LUS = { S: t("pique", "spades"), H: t("cœur", "hearts"), D: t("carreau", "diamonds"), C: t("trèfle", "clubs") };
  var CONTRATS = {
    capot: "Capot",
    capotb: t("Capot beloté", "Capot + belote"),
    generale: "Générale",
    generaleb: t("Générale belotée", "Générale + belote"),
  };
  var PLACES = [t("en bas", "bottom"), t("à droite", "right"), t("en haut", "top"), t("à gauche", "left")];

  var saisie = $("mq-saisie");
  var oui = $("mq-oui");
  var non = $("mq-non");
  var etat = Marque.nouvelle();
  var edition = -1; // donne en cours de correction
  var avant = null; // pour « Annuler » après un changement
  var minuterie;
  try {
    etat = Marque.lire(localStorage.getItem(CLE));
  } catch (e) {}

  function nom(i) {
    return etat.noms[i].trim() || t(["Nous", "Eux"][i], ["Us", "Them"][i]);
  }
  function garder() {
    try {
      localStorage.setItem(CLE, JSON.stringify(etat));
    } catch (e) {
      $("mq-perdu").hidden = false;
    }
  }
  function el(balise, classe, texte) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  }

  // Choix en cours ---------------------------------------------------------
  function choix(groupe) {
    var c = saisie.querySelector('input[name="' + groupe + '"]:checked');
    return c ? c.value : "";
  }
  function cocher(groupe, valeur) {
    saisie.querySelectorAll('input[name="' + groupe + '"]').forEach(function (r) {
      r.checked = r.value === String(valeur);
    });
  }
  function donneSaisie(r) {
    var c = choix("mq-contrat");
    return { p: +choix("mq-preneur"), c: +c || c, a: choix("mq-atout"), m: +choix("mq-mult"), r: r };
  }
  function vider() {
    edition = -1;
    ["mq-preneur", "mq-contrat", "mq-atout"].forEach(function (g) { cocher(g, "-"); });
    cocher("mq-mult", 1);
    viderAide();
  }
  function viderAide() {
    $("mq-points").value = "";
    $("mq-plis").checked = $("mq-belote").checked = false;
  }

  // Affichage ----------------------------------------------------------------
  function rendreSaisie() {
    var pret = choix("mq-preneur") !== "" && choix("mq-contrat") !== "";
    var d = donneSaisie(true);
    var auxPlis = typeof d.c === "string" && d.c !== "";
    var generale = auxPlis && d.c.indexOf("generale") === 0;
    var belote = $("mq-belote").checked;
    var brut = $("mq-points").value.trim();
    var points = /^\d{1,3}$/.test(brut) && +brut <= 162 ? +brut : -1;
    var plis = $("mq-plis").checked;
    var verdict = null;
    var texte = "";

    $("mq-champ-points").hidden = auxPlis;
    $("mq-champ-plis").hidden = !auxPlis;
    $("mq-plis-texte").textContent = generale
      ? t("Le preneur a fait les huit plis seul", "The taker won all eight tricks alone")
      : t("Les preneurs ont fait les huit plis", "The takers won all eight tricks");
    if (brut && points < 0) texte = t("Entre un nombre de 0 à 162.", "Enter a number from 0 to 162.");
    $("mq-points").setAttribute("aria-invalid", String(!!texte));
    if (!texte && pret && (auxPlis ? plis || belote : points >= 0)) {
      verdict = Marque.reussi(d.c, points, belote, plis ? 8 : 0);
      texte = auxPlis
        ? plis
          ? d.c.slice(-1) === "b" && !belote
            ? t("Il manque la belote : chuté.", "The belote is missing: failed.")
            : t("Contrat réussi.", "Contract made.")
          : t("Il faut les huit plis : chuté.", "All eight tricks are needed: failed.")
        : t(
            "Il fallait " + Marque.seuil(d.c, belote) + " points, il y en a " + points + " : " + (verdict ? "réussi." : "chuté."),
            Marque.seuil(d.c, belote) + " points needed, " + points + " made: " + (verdict ? "made." : "failed."),
          );
    } else if (!texte && brut && !pret) texte = t("Choisis d’abord qui a pris et le contrat.", "First choose who took and the contract.");
    $("mq-verdict").textContent = texte;

    // Une seule action en or : le résultat calculé, sinon celui de la donne
    // corrigée, sinon « Réussi ».
    var or = verdict !== null ? verdict : edition >= 0 ? etat.donnes[edition].r : true;
    [[oui, true], [non, false]].forEach(function (paire) {
      var b = paire[0];
      b.disabled = !pret;
      b.classList.toggle("primary", pret && or === paire[1]);
      b.classList.toggle("outline", !pret || or !== paire[1]);
      var g = Marque.gain(donneSaisie(paire[1]));
      b.lastElementChild.textContent = pret ? nom(g[0] ? 0 : 1) + " +" + (g[0] || g[1]) : "";
    });
    $("mq-invite").hidden = pret;
    $("mq-saisie-titre").textContent =
      edition < 0 ? t("Donne ", "Deal ") + (etat.donnes.length + 1) : t("Corriger la donne ", "Correct deal ") + (edition + 1);
    $("mq-correction").hidden = edition < 0;
  }

  function resume(d) {
    return (
      (CONTRATS[d.c] || d.c) + (d.a ? " " + ATOUTS_LUS[d.a] : "") +
      (d.m === 2 ? t(" coinché", " coinched") : d.m === 4 ? t(" surcoinché", " surcoinched") : "")
    );
  }

  function rendreListe(tot) {
    var corps = $("mq-donnes");
    corps.textContent = "";
    etat.donnes.forEach(function (d, i) {
      var tr = el("tr", i === edition ? "is-edition" : "");
      var num = el("th", "", String(i + 1));
      num.scope = "row";
      tr.appendChild(num);
      var contrat = el("td", "mq-contrat");
      var ligne = el("b", "", String(CONTRATS[d.c] || d.c) + " ");
      if (d.a) {
        var s = el("span", d.a === "H" || d.a === "D" ? "mq-rouge" : "", ATOUTS[d.a]);
        s.setAttribute("role", "img");
        s.setAttribute("aria-label", ATOUTS_LUS[d.a]);
        ligne.appendChild(s);
      }
      if (d.m > 1) ligne.appendChild(document.createTextNode(" ×" + d.m));
      contrat.appendChild(ligne);
      contrat.appendChild(el("small", "", nom(d.p) + (d.r ? t(", réussi", ", made") : t(", chuté", ", failed"))));
      tr.appendChild(contrat);
      var g = Marque.gain(d);
      [0, 1].forEach(function (e) {
        var td = el("td", "mq-gain");
        td.appendChild(el("b", "", g[e] ? "+" + g[e] : "–"));
        td.appendChild(el("small", "", tot.cumuls[i] ? String(tot.cumuls[i][e]) : t("hors partie", "not counted")));
        tr.appendChild(td);
      });
      var action = el("td");
      var b = el("button", "mq-crayon", "✎");
      b.type = "button";
      b.setAttribute("aria-label", t("Corriger la donne ", "Correct deal ") + (i + 1) + " : " + resume(d));
      b.addEventListener("click", function () { corriger(i); });
      action.appendChild(b);
      tr.appendChild(action);
      corps.insertBefore(tr, corps.firstChild); // la dernière en haut, sous la saisie
    });
    $("mq-liste").hidden = !etat.donnes.length;
  }

  function rendre() {
    var tot = Marque.totaux(etat.donnes, etat.cible);
    var fini = tot.gagnant >= 0;
    var place = Marque.donneur(etat);
    document.querySelectorAll("[data-nom]").forEach(function (e) {
      e.textContent = nom(+e.getAttribute("data-nom"));
    });
    document.querySelectorAll("[data-total]").forEach(function (e) {
      e.textContent = tot.scores[+e.getAttribute("data-total")];
    });
    document.querySelectorAll("[data-reste]").forEach(function (e) {
      var i = +e.getAttribute("data-reste");
      e.textContent = fini
        ? tot.gagnant === i ? t("Gagné", "Won") : ""
        : t("encore ", "") + nb(etat.cible - tot.scores[i]) + t("", " to go");
    });
    [0, 1].forEach(function (i) {
      var champ = $("mq-nom-" + i);
      if (champ !== document.activeElement) champ.value = etat.noms[i];
    });
    document.querySelectorAll("[data-place]").forEach(function (e) {
      e.classList.toggle("is-donneur", +e.getAttribute("data-place") === place);
    });
    $("mq-donneur-nom").textContent = nom(place % 2) + ", " + PLACES[place];
    $("mq-cible-dite").textContent = nb(etat.cible);
    document.querySelectorAll('[name="mq-cible"]').forEach(function (r) { r.checked = +r.value === etat.cible; });
    document.querySelectorAll('[name="mq-sens"]').forEach(function (r) { r.checked = +r.value === etat.sens; });

    // Une correction reste possible après la victoire.
    saisie.hidden = fini && edition < 0;
    $("mq-victoire").hidden = !fini || edition >= 0;
    $("mq-donneur").hidden = fini;
    if (fini) {
      $("mq-gagnant").textContent = nom(tot.gagnant);
      $("mq-score-final").textContent = nb(tot.scores[tot.gagnant]) + t(" à ", " to ") + nb(tot.scores[1 - tot.gagnant]) + t(" en ", " in ") + tot.cumuls.length + (tot.cumuls.length > 1 ? t(" donnes", " deals") : t(" donne", " deal"));
    }
    $("mq-effacer").hidden = !etat.donnes.length;
    $("mq-confirmer").hidden = true;
    rendreSaisie();
    rendreListe(tot);
    veiller(!fini && etat.donnes.length > 0);
    return tot;
  }

  // Changements ----------------------------------------------------------------
  function dire(texte, annulable) {
    $("mq-avis-texte").textContent = texte;
    $("mq-annuler").hidden = !annulable;
    $("mq-avis").classList.add("is-visible");
    clearTimeout(minuterie);
    minuterie = setTimeout(cacherAvis, 9000);
  }
  function cacherAvis() {
    // Au clavier ou à la souris dessus : il attend.
    if ($("mq-avis").contains(document.activeElement)) minuterie = setTimeout(cacherAvis, 3000);
    else $("mq-avis").classList.remove("is-visible");
  }
  function changer(fait, message) {
    avant = JSON.stringify(etat);
    fait();
    vider();
    garder();
    var tot = rendre();
    dire(message + " " + nom(0) + " " + nb(tot.scores[0]) + ", " + nom(1) + " " + nb(tot.scores[1]) + ".", true);
    if (tot.gagnant >= 0) {
      $("mq-avis").classList.remove("is-visible"); // il cacherait le nom du gagnant
      $("mq-gagnant").focus({ preventScroll: true });
      montrer($("mq-victoire"));
    } else {
      saisie.querySelector("input").focus({ preventScroll: true });
      montrer($("mq-feuille"));
    }
  }
  function montrer(e) {
    var haut = e.getBoundingClientRect().top;
    if (haut < document.querySelector(".header").offsetHeight || haut > window.innerHeight * 0.6)
      e.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  function valider(r) {
    var d = donneSaisie(r);
    var i = edition;
    changer(
      function () {
        if (i < 0) etat.donnes.push(d);
        else etat.donnes[i] = d;
      },
      i < 0 ? t("Donne notée.", "Deal added.") : t("Donne corrigée.", "Deal corrected."),
    );
  }
  function retirer(i) {
    changer(function () { etat.donnes.splice(i, 1); }, t("Donne " + (i + 1) + " retirée.", "Deal " + (i + 1) + " removed."));
  }
  function recommencer() {
    changer(function () {
      etat.premier = Marque.donneur(etat); // la donne continue de tourner
      etat.donnes = [];
    }, t("Nouvelle partie.", "New game."));
  }
  function corriger(i) {
    var d = etat.donnes[i];
    edition = i;
    $("mq-avis").classList.remove("is-visible");
    cocher("mq-preneur", d.p);
    cocher("mq-contrat", d.c);
    cocher("mq-atout", d.a || "-");
    cocher("mq-mult", d.m);
    viderAide();
    rendre();
    montrer(saisie);
    saisie.querySelector("input:checked").focus({ preventScroll: true });
  }

  saisie.addEventListener("input", function () {
    $("mq-avis").classList.remove("is-visible"); // il couvrirait les boutons
    rendreSaisie();
  });
  saisie.addEventListener("submit", function (e) { e.preventDefault(); });
  oui.addEventListener("click", function () { valider(true); });
  non.addEventListener("click", function () { valider(false); });
  $("mq-supprimer").addEventListener("click", function () { retirer(edition); });
  $("mq-laisser").addEventListener("click", function () {
    var i = edition;
    vider();
    rendre();
    var crayons = $("mq-donnes").querySelectorAll("button");
    crayons[crayons.length - 1 - i].focus();
  });
  $("mq-defaire").addEventListener("click", function () { retirer(etat.donnes.length - 1); });
  $("mq-annuler").addEventListener("click", function () {
    // Les donnes seulement : un nom changé entre-temps reste.
    var ancien = Marque.lire(avant);
    etat.donnes = ancien.donnes;
    etat.premier = ancien.premier;
    vider();
    garder();
    rendre();
    dire(t("C’est annulé.", "Undone."), false);
  });
  $("mq-revanche").addEventListener("click", recommencer);
  $("mq-effacer").addEventListener("click", function () {
    if (Marque.totaux(etat.donnes, etat.cible).gagnant >= 0) return recommencer();
    $("mq-effacer").hidden = true;
    $("mq-confirmer").hidden = false;
    $("mq-garder").focus();
  });
  $("mq-garder").addEventListener("click", function () {
    $("mq-effacer").hidden = false;
    $("mq-confirmer").hidden = true;
    $("mq-effacer").focus();
  });
  $("mq-effacer-oui").addEventListener("click", recommencer);
  $("mq-donneur").addEventListener("click", function () {
    etat.premier = (etat.premier + etat.sens + 4) % 4;
    garder();
    rendre();
  });
  [0, 1].forEach(function (i) {
    $("mq-nom-" + i).addEventListener("input", function () {
      etat.noms[i] = this.value;
      garder();
      rendre();
    });
  });
  $("mq-reglages").addEventListener("change", function (e) {
    if (e.target.name === "mq-cible") etat.cible = +e.target.value;
    else {
      var place = Marque.donneur(etat); // le donneur du moment ne bouge pas
      etat.sens = +e.target.value;
      etat.premier = (((place - etat.sens * etat.donnes.length) % 4) + 4) % 4;
    }
    garder();
    rendre();
  });
  // Même feuille ouverte dans un autre onglet : la dernière écrite fait foi.
  window.addEventListener("storage", function (e) {
    if (e.key !== CLE) return;
    etat = Marque.lire(e.newValue);
    vider();
    rendre();
  });

  // Partage --------------------------------------------------------------------
  function copier(texte) {
    var zone = el("textarea", "visually-hidden");
    zone.value = texte;
    document.body.appendChild(zone);
    zone.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {}
    document.body.removeChild(zone);
    return ok ? Promise.resolve() : Promise.reject();
  }
  document.querySelectorAll("[data-partager]").forEach(function (b) {
    b.addEventListener("click", function () {
      var tot = Marque.totaux(etat.donnes, etat.cible);
      var texte =
        "Coinche" + t(" : ", ": ") + nom(0) + " " + nb(tot.scores[0]) + " – " + nom(1) + " " + nb(tot.scores[1]) + "\n" +
        (tot.gagnant >= 0
          ? t("Victoire : ", "Winner: ") + nom(tot.gagnant)
          : t("Partie en ", "Playing to ") + nb(etat.cible)) +
        ", " + tot.cumuls.length + t(tot.cumuls.length > 1 ? " donnes" : " donne", tot.cumuls.length > 1 ? " deals" : " deal") + "\n" +
        document.querySelector('link[rel="canonical"]').href;
      if (navigator.share) return navigator.share({ text: texte }).catch(function () {}); // refermé sans partager
      (navigator.clipboard ? navigator.clipboard.writeText(texte).catch(function () { return copier(texte); }) : copier(texte)).then(
        function () { dire(t("Score copié, à coller où tu veux.", "Score copied, paste it anywhere."), false); },
        function () { dire(t("Ce navigateur refuse la copie.", "This browser blocks copying."), false); },
      );
    });
  });

  // Grand affichage : lisible des deux côtés de la table -------------------------
  var grand = $("mq-grand");
  function fermer() {
    grand.hidden = true;
    document.body.classList.remove("mq-fige");
    $("mq-ouvrir").focus();
  }
  $("mq-ouvrir").addEventListener("click", function () {
    grand.hidden = false;
    document.body.classList.add("mq-fige");
    $("mq-fermer").focus();
  });
  grand.addEventListener("click", fermer);
  grand.addEventListener("keydown", function (e) {
    if (e.key === "Escape") fermer();
    if (e.key === "Tab") e.preventDefault(); // un seul bouton dans la fenêtre
  });

  // Écran allumé pendant la partie, là où le navigateur le permet ----------------
  var verrou = null;
  var voulu = false;
  function veiller(oui) {
    voulu = oui;
    if (!oui) {
      if (verrou) verrou.release();
      verrou = null;
    } else if (!verrou && navigator.wakeLock && document.visibilityState === "visible") {
      navigator.wakeLock.request("screen").then(function (v) {
        if (!voulu || verrou) return v.release();
        verrou = v;
        $("mq-allume").hidden = false;
        v.addEventListener("release", function () {
          verrou = null;
          $("mq-allume").hidden = true;
        });
      }).catch(function () {}); // économie de batterie : l'écran s'éteint comme d'habitude
    }
  }
  document.addEventListener("visibilitychange", function () { veiller(voulu); });

  vider();
  rendre();
  $("mq-outil").hidden = false;
})();
