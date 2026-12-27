// Mouvements en ressort sans rebond (amortissement critique) : départ franc
// (partir de l'arrêt paraît mou), arrivée en douceur, et une cible changée en route garde l'élan au
// lieu de repartir de zéro. Solution exacte de l'équation du ressort : même
// trajet à 60 ou 120 images par seconde, sans jamais s'emballer.
// w : vivacité ; 95 % du trajet en 4,3 / w secondes (24 → 0,18 s).
const KICK = 0.35; // élan de départ : 0 part de l'arrêt, 1 à pleine vitesse
const PRES = 0.001; // px, radian ou échelle : arrivé

export function createMotion(instant = false) {
  const moving = new Map(); // objet → { propriété: { to, v (par s), w, wait (ms) } }

  return {
    // wait : attente avant de partir ; gardée si la cible change entre-temps.
    glide(obj, goals, w = 24, wait = 0) {
      if (instant) return void Object.assign(obj, goals);
      const props = moving.get(obj) || {};
      moving.set(obj, props);
      for (const k in goals) {
        const old = props[k];
        const v = old && !old.wait ? old.v : KICK * w * (goals[k] - obj[k]);
        props[k] = { to: goals[k], v, w, wait: Math.max(wait, old ? old.wait : 0) };
      }
    },
    // Élan (par seconde) ajouté : impulsion, ou vitesse du doigt qui lâche.
    push(obj, speeds) {
      if (instant) return;
      const props = moving.get(obj) || {};
      moving.set(obj, props);
      for (const k in speeds) {
        if (!speeds[k]) continue; // à l'arrêt : glide donnera l'élan de départ
        props[k] = props[k] || { to: obj[k], v: 0, w: 16, wait: 0 };
        props[k].v += speeds[k];
      }
    },
    speed: (obj, k) => moving.get(obj)?.[k]?.v || 0,
    stop: (obj) => void moving.delete(obj),
    step(ms) {
      for (const [obj, props] of moving) {
        let busy = obj.active !== false; // détruit par Phaser : oublié
        if (busy) {
          busy = false;
          for (const k in props) {
            const p = props[k];
            const dt = Math.max(0, ms - p.wait) / 1000;
            p.wait = Math.max(0, p.wait - ms);
            busy = true;
            if (!dt) continue;
            const d = obj[k] - p.to;
            const c = p.v + p.w * d;
            const e = Math.exp(-p.w * dt);
            const left = (d + c * dt) * e;
            p.v = (p.v - p.w * c * dt) * e;
            if (Math.abs(left) < PRES && Math.abs(p.v) < PRES * p.w) {
              obj[k] = p.to;
              delete props[k];
            } else obj[k] = p.to + left;
          }
        }
        if (!busy) moving.delete(obj);
      }
    },
  };
}
