/* ===========================================================
   BIG HEAD FOOTBALL — DUEL DE LANCER : règles et physique (navigateur + serveur)
   Même fichier des deux côtés : le serveur recalcule le score à partir des gestes
   envoyés (angle, puissance), jamais à partir d'un score annoncé par le client.

   Une graine (texte) → 5 lancers identiques pour les deux joueurs :
   distance du receveur, position, course latérale, vent.
   Geste : { a: angle en degrés (−30…30, + = vers la droite), p: puissance (0…1) }.
   Unités : yards (x = latéral, y = vers l'avant), secondes, mph.
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DuelCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const THROWS = 7;
  const MIN_YDS = 6, MAX_YDS = 62;            // portée selon la puissance
  const MAX_ANGLE = 38;
  const RINGS = [1.7, 3.2, 5.0, 7.2];          // rayons des cibles (yards) : larges, esprit arcade
  const RING_PTS = [100, 70, 40, 15];
  const MAX_SCORE = THROWS * RING_PTS[0];

  // Graine texte → générateur déterministe (xmur3 + mulberry32)
  function rng(seed) {
    let h = 1779033703 ^ String(seed).length;
    for (let i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); let a = (h ^= h >>> 16) >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const round1 = (v) => Math.round(v * 10) / 10;
  const WIND_K = 0.22;   // dérive du vent : yards par mph et par seconde de vol

  // Les 7 lancers d'une graine : de plus en plus loin, vent et course de plus en plus marqués.
  // Course en ligne droite (prévisible) : on vise en lisant le vent et la course du receveur.
  function rounds(seed) {
    const r = rng('rounds|' + seed), out = [];
    for (let i = 0; i < THROWS; i++) {
      const dist = round1(12 + i * 6.5 + r() * 7);                       // 12 → ~58 yards
      const x = round1((r() * 2 - 1) * (6 + i * 2));                     // position latérale
      const wu = r() * 2 - 1, wind = (wu < 0 ? -1 : 1) * Math.round(4 + Math.abs(wu) * (5 + i * 2.6));   // mph, + = vers la droite (jamais calme)
      const drift = round1((r() < .5 ? -1 : 1) * (1.2 + r() * (1 + i * .8)));   // course (yards/s)
      out.push({ dist, x, wind, drift });
    }
    // Course en profondeur (tirage séparé : ne change pas les autres valeurs) → trajet en diagonale.
    const rd = rng('depth|' + seed);
    out.forEach((o, i) => {
      let vy = round1((rd() < .5 ? -1 : 1) * (0.8 + rd() * (0.6 + i * .35)));   // yards/s, + = s'éloigne
      const t = 0.55 + o.dist / 28;
      if (o.dist + vy * t > MAX_YDS - 4 || o.dist + vy * t < MIN_YDS + 6) vy = -vy;  // reste dans la portée
      o.vy = vy;
    });
    return out;
  }

  // Trajectoire d'un geste : point d'impact et temps de vol.
  function flight(round, input) {
    const a = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, Number(input && input.a) || 0));
    const p = Math.max(0, Math.min(1, Number(input && input.p) || 0));
    const range = MIN_YDS + p * (MAX_YDS - MIN_YDS);
    const t = 0.55 + range / 28;                                         // temps de vol (s)
    const windDrift = round.wind * WIND_K * t;                            // dérive due au vent (yards)
    const x = range * Math.tan(a * Math.PI / 180) + windDrift;
    return { x, y: range, t, range, windDrift, a, p };
  }
  // Position du receveur au temps t (il court en diagonale pendant le vol)
  function targetAt(round, t) { return { x: round.x + round.drift * t + (round.weave || 0) * (Math.sin(3.7 * t + (round.ph || 0)) - Math.sin(round.ph || 0)), y: round.dist + (round.vy || 0) * t }; }
  // Temps de vol d'un ballon lancé pile sur le receveur (portée R = dist + vy·t, t = 0,55 + R/28)
  function arrive(round) { const vy = round.vy || 0, R = (round.dist + .55 * vy) / (1 - vy / 28); return { t: 0.55 + R / 28, R }; }
  function points(d) { for (let i = 0; i < RINGS.length; i++) if (d <= RINGS[i]) return RING_PTS[i]; return 0; }

  function throwResult(round, input) {
    const f = flight(round, input), tg = targetAt(round, f.t);
    const d = Math.hypot(f.x - tg.x, f.y - tg.y);
    return { x: f.x, y: f.y, t: f.t, tx: tg.x, ty: tg.y, d: round1(d), pts: points(d) };
  }

  // Gestes valides : THROWS objets { a, p } numériques dans les bornes.
  function validInputs(inputs) {
    return Array.isArray(inputs) && inputs.length === THROWS && inputs.every(i => i && typeof i === 'object'
      && Number.isFinite(i.a) && Number.isFinite(i.p) && Math.abs(i.a) <= MAX_ANGLE && i.p >= 0 && i.p <= 1);
  }
  function clean(inputs) { return inputs.map(i => ({ a: Math.round(i.a * 100) / 100, p: Math.round(i.p * 1000) / 1000 })); }

  function score(seed, inputs) {
    const R = rounds(seed), throws = R.map((r, i) => throwResult(r, inputs[i] || { a: 0, p: 0 }));
    return { total: throws.reduce((s, t) => s + t.pts, 0), throws };
  }

  // Geste parfait pour un lancer (vise le receveur là où il sera, en tenant compte du vent)
  function solve(round) {
    const { t, R } = arrive(round);
    const p = Math.max(0, Math.min(1, (R - MIN_YDS) / (MAX_YDS - MIN_YDS)));
    const tx = targetAt(round, t).x, wind = round.wind * WIND_K * t;
    const a = Math.atan((tx - wind) / R) * 180 / Math.PI;
    return { a: Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, a)), p };
  }
  // Adversaire simulé : geste parfait + erreur gaussienne selon son niveau (0 = maladroit, 1 = élite).
  function bot(seed, skill, salt) {
    const r = rng('bot|' + seed + '|' + (salt || '')), g = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const k = 1 - Math.max(0, Math.min(1, Number(skill) || 0));
    return clean(rounds(seed).map((rd) => {
      const s = solve(rd);
      return { a: Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, s.a + g() * (0.8 + 5.4 * k))), p: Math.max(0, Math.min(1, s.p + g() * (0.016 + 0.09 * k))) };
    }));
  }

  return { THROWS, MIN_YDS, MAX_YDS, MAX_ANGLE, RINGS, RING_PTS, MAX_SCORE, rng, rounds, flight, targetAt, arrive, points, throwResult, validInputs, clean, score, solve, bot };
});
