// Diaporamas de la page Événements.
const carousels = [...document.querySelectorAll("[data-carousel]")].map(
  (carousel) => {
    const images = [...carousel.querySelectorAll("img")];
    const dots = carousel.querySelector(".event-carousel-dots");
    let current = 0;
    // Seule la première photo est chargée avec la page ; les voisines suivent.
    const load = (index) => {
      const image = images[(index + images.length) % images.length];
      if (!image.dataset.src) return;
      image.src = image.dataset.src;
      image.removeAttribute("data-src");
    };
    const show = (index) => {
      const next = (index + images.length) % images.length;
      [next, next + 1, next - 1].forEach(load);
      if (
        next === current &&
        images[current].classList.contains("is-active")
      )
        return;
      images.forEach((image) => image.classList.remove("is-leaving"));
      images[current].classList.remove("is-active");
      images[current].classList.add("is-leaving");
      current = next;
      images[current].classList.remove("is-leaving");
      images[current].classList.add("is-active");
      dots
        .querySelectorAll("button")
        .forEach((dot, i) => {
          dot.classList.toggle("is-active", i === current);
          dot.setAttribute("aria-current", String(i === current));
        });
    };
    images.forEach((_, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", i18n.t("Afficher la photo ", "Show photo ") + (i + 1));
      dot.addEventListener("click", () => show(i));
      dot.setAttribute("aria-current", String(i === 0));
      dots.append(dot);
    });
    const previous = document.createElement("button");
    previous.type = "button";
    previous.className =
      "event-carousel-arrow event-carousel-arrow--previous";
    previous.setAttribute("aria-label", i18n.t("Photo précédente", "Previous photo"));
    previous.innerHTML = "&#8249;";
    previous.addEventListener("click", () => show(current - 1));
    const next = document.createElement("button");
    next.type = "button";
    next.className = "event-carousel-arrow event-carousel-arrow--next";
    next.setAttribute("aria-label", i18n.t("Photo suivante", "Next photo"));
    next.innerHTML = "&#8250;";
    next.addEventListener("click", () => show(current + 1));
    carousel.append(previous, next);
    images[0].classList.add("is-active");
    carousel.setAttribute("role", "group");
    dots.setAttribute("role", "group");
    return {
      carousel,
      load,
      show,
      get current() {
        return current;
      },
    };
  },
);

// Défilement automatique des seuls diaporamas à l'écran, onglet visible,
// et jamais si l'utilisateur a demandé moins d'animations.
const onScreen = new Set();
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return onScreen.delete(e.target);
      onScreen.add(e.target);
      const { load } = carousels.find((c) => c.carousel === e.target);
      load(1);
      load(-1);
    }),
  );
  carousels.forEach(({ carousel }) => io.observe(carousel));
} else carousels.forEach(({ carousel }) => onScreen.add(carousel));
let timer;
const start = () => {
  clearInterval(timer);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  timer = setInterval(() => {
    if (document.hidden || document.querySelector(".lightbox[open]")) return;
    carousels.forEach(({ carousel, show, current }) => {
      if (onScreen.has(carousel)) show(current + 1);
    });
  }, 4000);
};
const stop = () => clearInterval(timer);
// Qui feuillette lui-même garde la main : plus de défilement auto.
let browsed = false;
carousels.forEach((c) => {
  const { carousel, show } = c;
  carousel.addEventListener("mouseenter", stop);
  carousel.addEventListener("mouseleave", () => browsed || start());
  carousel.addEventListener("focusin", stop);
  carousel.addEventListener("focusout", () => browsed || start());
  carousel.addEventListener("click", (e) => {
    if (e.target.closest("button")) {
      browsed = true;
      stop();
    }
  });
  let x0 = null;
  let t0 = 0;
  carousel.addEventListener(
    "touchstart",
    (e) => {
      x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
      t0 = performance.now();
    },
    { passive: true },
  );
  carousel.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    const fast = Math.abs(dx) / (performance.now() - t0) > 0.4;
    x0 = null;
    if (Math.abs(dx) > 50 || (fast && Math.abs(dx) > 20)) {
      show(c.current + (dx < 0 ? 1 : -1));
      browsed = true;
      stop();
    }
  });
});
start();
