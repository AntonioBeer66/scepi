// Chrome sur Android limite à 60 images par seconde tout ce que la page
// dessine, même sur un écran 120 Hz (kThrottleMainFrameTo60Hz dans Chromium).
// Un worker n'est pas limité : il donne le rythme de l'écran, et le jeu dessine
// dans un canevas détaché de la page, affiché sans attendre l'image de celle-ci.
// Inutile dans l'appli (« ; wv) » : la WebView n'est pas limitée) et ailleurs.
import { WEBGL } from "phaser";

const limited = () => {
  const ua = navigator.userAgent;
  // Les tablettes se disent « X11; Linux » : l'écran tactile les trahit.
  const android = /Android/.test(ua) || (/X11; Linux/.test(ua) && navigator.maxTouchPoints > 0);
  return android && /Chrome\//.test(ua) && !ua.includes("; wv)");
};

const TICK = "onmessage = () => requestAnimationFrame((t) => postMessage(performance.timeOrigin + t));";

// Réglages à ajouter à Phaser.Game ; {} : Phaser garde sa boucle habituelle.
export function fastClock(render) {
  if (!limited() || !window.Worker || !HTMLCanvasElement.prototype.transferControlToOffscreen) return {};
  const canvas = document.createElement("canvas");
  let surface, context, worker;
  try {
    surface = canvas.transferControlToOffscreen();
    context = surface.getContext("webgl", { alpha: true, stencil: true, ...render });
    const url = URL.createObjectURL(new Blob([TICK], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
  } catch {
    return {};
  }
  if (!context) {
    worker.terminate();
    return {};
  }
  // Phaser règle la taille et écoute la perte du contexte sur l'élément.
  for (const side of ["width", "height"])
    Object.defineProperty(canvas, side, {
      get: () => surface[side],
      set: (v) => (surface[side] = v),
    });
  for (const type of ["webglcontextlost", "webglcontextrestored"])
    surface.addEventListener(type, (event) => {
      event.preventDefault();
      canvas.dispatchEvent(new Event(type));
    });

  const preBoot = (game) => {
    const { raf } = game.loop;
    const { start, stop, destroy } = raf;
    let waiting = false; // une seule demande en cours : jamais de file d'attente
    const ask = () => {
      if (waiting) return;
      waiting = true;
      worker.postMessage(0);
    };
    worker.onmessage = ({ data }) => {
      waiting = false;
      if (!raf.isRunning) return;
      ask(); // la suivante d'abord : dessiner ne décale pas le rythme
      raf.callback(data - performance.timeOrigin);
    };
    raf.start = (callback) => {
      if (raf.isRunning) return;
      raf.callback = callback;
      raf.isRunning = true;
      ask();
    };
    raf.stop = () => (raf.isRunning = false);
    raf.destroy = () => {
      worker.terminate();
      destroy.call(raf);
    };
    // Worker refusé ou en panne : boucle habituelle de Phaser.
    worker.onerror = () => {
      const { isRunning, callback } = raf;
      Object.assign(raf, { start, stop, isRunning: false });
      if (isRunning) raf.start(callback);
    };
  };
  return { type: WEBGL, canvas, context, callbacks: { preBoot } };
}
