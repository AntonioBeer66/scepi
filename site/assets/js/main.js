const toggle = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#navigation");
// Racine du site en chemin relatif, tirée du lien du logo (« ../../ » selon
// la profondeur) : juste en ligne comme en ouvrant les fichiers de site/.
// Sans « ?. » : les WebView Android d'avant Chrome 80 refuseraient tout le
// fichier, menu mobile compris.
const brandLink = document.querySelector(".brand");
const siteRoot = (
  (brandLink && brandLink.getAttribute("href")) || "/index.html"
).replace(/index\.html$/, "");

// Les pages anglaises sont dans /en/ : assets/ est un cran plus haut que leurs pages.
const assetsRoot = i18n.en ? `../${siteRoot}` : siteRoot;

// Lien transversal vers la rubrique Actualités, y compris sur les pages
// historiques qui partagent le même script de navigation.
// Le sélecteur de langue est le dernier lien du menu : « Actus » s'insère avant
// le dernier vrai lien (Contact), pas avant lui.
const actusLabel = i18n.t("Actus", "News");
const navLinks = navigation ? [...navigation.querySelectorAll("a:not(.lang-switch)")] : [];
if (
  navigation &&
  !navLinks.some((link) => link.textContent.trim().toLowerCase() === actusLabel.toLowerCase())
) {
  const actusLink = document.createElement("a");
  actusLink.href = `${siteRoot}actus/index.html`;
  actusLink.textContent = actusLabel;
  if (window.location.pathname.includes("/actus/")) {
    actusLink.setAttribute("aria-current", "page");
  }
  navigation.insertBefore(actusLink, navLinks[navLinks.length - 1]);
}

// Bouton « Appli Android » en bas de chaque page (APK compilé depuis
// android/, voir README) : proposé seulement sur Android, et masqué dans
// l'appli elle-même (WebView : « ; wv) »).
const footerSocial = document.querySelector(".footer-social");
// Les pages d'information restent accessibles depuis tout le site, y compris
// lorsque le pied de page est rendu dans une page de jeu.
const footerBottom = document.querySelector(".footer-bottom");
if (footerBottom && !footerBottom.querySelector("[data-legal-links]")) {
  const legalLinks = document.createElement("span");
  legalLinks.dataset.legalLinks = "";
  legalLinks.innerHTML = `<a href="${siteRoot}confidentialite/index.html">${i18n.t("Confidentialité", "Privacy")}</a> · <a href="${siteRoot}cookies/index.html">Cookies</a> · <a href="${siteRoot}accessibilite/index.html">${i18n.t("Accessibilité", "Accessibility")}</a>`;
  footerBottom.append(legalLinks);
}
if (
  footerSocial &&
  /Android/i.test(navigator.userAgent) &&
  !navigator.userAgent.includes("; wv)")
) {
  const app = document.createElement("a");
  app.className = "footer-app";
  app.href = `${assetsRoot}assets/app/scepinvaders.apk`;
  app.setAttribute("download", "");
  app.innerHTML = `<span aria-hidden="true">↓</span> ${i18n.t("Appli Android", "Android app")}`;
  footerSocial.after(app);
}

function closeMenu(returnFocus = false) {
  navigation.classList.remove("is-open");
  toggle.setAttribute("aria-expanded", "false");
  if (returnFocus) toggle.focus();
}

toggle.addEventListener("click", () => {
  const open = toggle.getAttribute("aria-expanded") !== "true";
  toggle.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("is-open", open);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && toggle.getAttribute("aria-expanded") === "true")
    closeMenu(true);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest(".header")) closeMenu();
});
// Page suivante : le menu ne reste pas photographié dans le fondu.
addEventListener("pageswap", () => closeMenu());

// addListener : Safari d’avant la version 14, où addEventListener manque ici.
const wideMenu = matchMedia("(min-width: 761px)");
if (wideMenu.addEventListener) wideMenu.addEventListener("change", () => closeMenu());
else wideMenu.addListener(() => closeMenu());

// Parties de coinche en cours (accueil, ludothèque), lues sur le serveur de
// jeu ; rien ne s'affiche s'il ne répond pas (fichiers ouverts en local).
const liveTables = document.querySelectorAll("[data-live-tables]");
if (liveTables.length && /^https?:$/.test(location.protocol)) {
  const plural = (n, word) => `${n} ${word}${(i18n.en ? n !== 1 : n > 1) ? "s" : ""}`;
  fetch("/api/tables?compteur") // mis en cache quelques secondes (worker/index.js)
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((tables) => {
      let games = 0;
      let players = 0;
      for (const t of tables) {
        if (t.phase !== "ATTENTE" && t.phase !== "TERMINEE") games++;
        for (const p of t.players) if (p.name && p.isConnected) players++;
      }
      const text = games
        ? i18n.t(
            `${plural(games, "partie")} de coinche en cours`,
            `${plural(games, "coinche game")} in progress`,
          ) + (players ? ` · ${plural(players, i18n.t("joueur", "player"))} ${i18n.t("en ligne", "online")}` : "")
        : players
          ? i18n.t(
              `${plural(players, "joueur")} autour des tables : rejoins-les`,
              `${plural(players, "player")} at the tables: join them`,
            )
          : i18n.t("Tables libres : lance la première partie", "Tables are free: start the first game");
      liveTables.forEach((el) => {
        el.textContent = text;
        el.hidden = false;
      });
    })
    .catch(() => {});
}

// Photos des événements en grand : un clic ouvre la visionneuse, flèches ou
// glisser pour passer à la suivante du même album, Échap pour fermer.
const galleryImages = document.querySelectorAll(
  "[data-carousel] img, .extra-mosaic img",
);
if (galleryImages.length && window.HTMLDialogElement) {
  const box = document.createElement("dialog");
  box.className = "lightbox";
  box.setAttribute("aria-label", i18n.t("Photo en grand", "Enlarged photo"));
  box.innerHTML =
    "<figure><figcaption></figcaption></figure>" +
    `<button type="button" class="lightbox-prev" aria-label="${i18n.t("Photo précédente", "Previous photo")}">‹</button>` +
    `<button type="button" class="lightbox-next" aria-label="${i18n.t("Photo suivante", "Next photo")}">›</button>` +
    `<button type="button" class="lightbox-close" aria-label="${i18n.t("Fermer", "Close")}">✕</button>`;
  document.body.append(box);
  const caption = box.querySelector("figcaption");
  const big = new Image(); // source posée à l'ouverture
  caption.before(big);
  let album = [];
  let index = 0;
  const show = (i) => {
    index = (i + album.length) % album.length;
    big.src = album[index].currentSrc || album[index].src || album[index].dataset.src;
    big.alt = album[index].alt;
    caption.textContent = `${album[index].alt} · ${index + 1}/${album.length}`;
    box.classList.toggle("is-single", album.length < 2);
  };
  galleryImages.forEach((img) => {
    img.classList.add("is-zoomable");
    // Ouvrable au clavier aussi ; un carrousel n'a qu'un arrêt de tabulation
    // (ses photos sont empilées), qui ouvre la photo affichée.
    const carousel = img.closest("[data-carousel]");
    img.tabIndex = !carousel || img === carousel.querySelector("img") ? 0 : -1;
    img.setAttribute("role", "button");
    img.addEventListener("click", () => {
      album = [...img.parentElement.querySelectorAll("img")];
      show(album.indexOf(img));
      box.showModal();
    });
    img.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      ((carousel && carousel.querySelector("img.is-active")) || img).click();
    });
  });
  box.querySelector(".lightbox-prev").addEventListener("click", () => show(index - 1));
  box.querySelector(".lightbox-next").addEventListener("click", () => show(index + 1));
  box.querySelector(".lightbox-close").addEventListener("click", () => box.close());
  // Clic sur le fond (hors photo et boutons) : fermer.
  box.addEventListener("click", (e) => {
    if (e.target === box) box.close();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(index - 1);
    else if (e.key === "ArrowRight") show(index + 1);
  });
  // Glisser : la photo suit le doigt, puis part du côté du geste (assez loin
  // ou assez vif) ou revient au centre. Au bout de l'album, elle résiste.
  let swipe = null;
  const ease = "transform .28s cubic-bezier(.2,.8,.2,1), opacity .28s";
  box.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return (swipe = null);
      const { clientX } = e.touches[0];
      swipe = { x0: clientX, x: clientX, t: performance.now(), v: 0 };
      big.style.transition = "none";
    },
    { passive: true },
  );
  box.addEventListener(
    "touchmove",
    (e) => {
      if (!swipe) return;
      const x = e.touches[0].clientX;
      const now = performance.now();
      swipe.v = (x - swipe.x) / Math.max(now - swipe.t, 1);
      Object.assign(swipe, { x, t: now });
      let dx = x - swipe.x0;
      if (album.length < 2) dx = (dx * 0.55 * 300) / (300 + 0.55 * Math.abs(dx));
      big.style.transform = `translateX(${dx}px)`;
    },
    { passive: true },
  );
  box.addEventListener("touchend", () => {
    if (!swipe) return;
    const dx = swipe.x - swipe.x0;
    const v = performance.now() - swipe.t < 80 ? swipe.v : 0;
    swipe = null;
    big.style.transition = ease;
    const dir = Math.abs(dx) > innerWidth * 0.25 || (Math.abs(dx) > 10 && Math.abs(v) > 0.5) ?Math.sign(v || dx) : 0;
    if (!dir || album.length < 2 || Math.sign(dx) !== dir) {
      big.style.transform = "";
      return;
    }
    // Sort du côté du geste, la suivante entre par l'autre.
    big.style.transform = `translateX(${dir * innerWidth}px)`;
    big.style.opacity = "0";
    setTimeout(() => {
      show(index - dir);
      big.style.transition = "none";
      big.style.transform = `translateX(${-dir * innerWidth * 0.3}px)`;
      big.getBoundingClientRect(); // repart de là
      big.style.transition = ease;
      big.style.transform = "";
      big.style.opacity = "";
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
  });
  box.addEventListener("close", () => {
    big.style.transition = "none";
    big.style.transform = big.style.opacity = "";
  });
}

// Bouton « Copier » (adresse e-mail de la page Contact).
for (const btn of document.querySelectorAll("[data-copy]")) {
  btn.setAttribute("aria-live", "polite");
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = i18n.t("Copié !", "Copied!");
      btn.classList.add("is-done");
    } catch {
      btn.textContent = i18n.t("Sélectionnez l’adresse", "Select the address");
    }
    setTimeout(() => {
      btn.textContent = i18n.t("Copier", "Copy");
      btn.classList.remove("is-done");
    }, 2000);
  });
}

// Mouvement des pages vitrines (styles.css), jamais autour d'un jeu.
if (
  window.IntersectionObserver &&
  Element.prototype.animate &&
  matchMedia("(prefers-reduced-motion: no-preference)").matches &&
  !document.querySelector("#game-view, [data-invaders], .chess-band, .ec-page, .qc-page, .mq-regles, .legal")
) {
  // Titres : chacun sort de sa ligne à son arrivée à l'écran.
  const entre = new IntersectionObserver(
    (vus) => {
      for (const vu of vus) {
        if (!vu.isIntersecting && vu.boundingClientRect.top > 0) continue;
        entre.unobserve(vu.target);
        vu.target.classList.remove("rv");
        // Déjà dépassé, ou retrouvé en remontant : en place, sans geste.
        if (!vu.isIntersecting || vu.boundingClientRect.top < innerHeight / 2) continue;
        vu.target.animate(
          [
            { transform: "translateY(105%)", clipPath: "inset(-10% -5% 115% -5%)" },
            { transform: "none", clipPath: "inset(-10% -5% -10% -5%)" },
          ],
          { duration: 750, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        );
      }
    },
    { rootMargin: "0px 0px -80px 0px" },
  );
  for (const titre of document.querySelectorAll("main h2, .footer-inner > p")) {
    if (titre.getBoundingClientRect().top < innerHeight) continue;
    titre.classList.add("rv");
    entre.observe(titre);
  }
  // Molette adoucie. Au doigt, le défilement du téléphone reste le sien.
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const lenis = document.createElement("script");
    lenis.src = "/assets/js/lenis.min.js";
    lenis.onload = () =>
      new Lenis({ autoRaf: true, anchors: true, prevent: (el) => el.matches("dialog, textarea") });
    document.head.append(lenis);
  }
}

// Hors ligne : la coinche contre l'ordinateur et les pages déjà vues (sw.js).
// En ouvrant les fichiers de site/ directement, l'inscription échoue sans gêne.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
