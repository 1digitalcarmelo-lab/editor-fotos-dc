// Edición Filmarte: revelado fotográfico local, sin regenerar píxeles ni sujetos.
export const FILMARTE_MODES = Object.freeze({
  filmarte: 'Filmarte · Cálido premium',
  filmarte_vals: 'Filmarte · Vals boutique',
  filmarte_fiesta: 'Filmarte · Baile y fiesta',
  filmarte_mesas: 'Filmarte · Mesas y detalles',
});
export const isFilmarte = mode => Object.hasOwn(FILMARTE_MODES, mode);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const roundEV = n => Math.round(n * 20) / 20;
const lin = n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
const srgb = n => n <= .0031308 ? n * 12.92 : 1.055 * n ** (1 / 2.4) - .055;
const facesMode = mode => mode !== 'filmarte_mesas';

export function filmarteTone(auto, stats, mode) {
  const vals = mode === 'filmarte_vals', party = mode === 'filmarte_fiesta', tables = !facesMode(mode);
  const bright = stats.med > .53 || stats.clipped > .055;
  const dark = stats.med < .27;
  return {
    exp: roundEV(clamp(auto.exp * (vals || party ? .46 : .72) - (bright ? .12 : 0), -.5, vals || party ? .35 : .65)),
    con: clamp(auto.con + (tables ? 9 : vals ? 7 : 4), 5, 22),
    hi: clamp(auto.hi - (bright ? 22 : vals || party ? 16 : 12), -52, -12),
    sh: clamp(auto.sh + (dark ? 8 : 3), 3, vals || party ? 18 : 23),
    wh: clamp(auto.wh * .35 - (bright ? 7 : 0), -12, 9),
    bl: clamp(auto.bl - (vals ? 9 : 5), -18, 4),
    temp: clamp(auto.temp + (tables ? 8 : 5), -5, 13),
    tint: clamp(auto.tint, -7, 7),
    vib: party ? 23 : tables ? 19 : vals ? 17 : 14,
    sat: tables ? 2 : -3,
    cla: tables ? 12 : 3,
    sharp: dark ? 6 : 10,
    vig: vals ? -34 : party ? -27 : tables ? -22 : -24,
    noise: dark ? 10 : 0,
    dehaze: tables ? 5 : 0,
    bw: false, fade: 0, shH: 0, shS: 0, hiH: 0, hiS: 0,
  };
}

// Se conservan máscaras manuales; las automáticas se reemplazan y nunca se acumulan.
export function filmartePeople(tone, faces, luminance, mode, previousMasks = []) {
  const manual = previousMasks.filter(m => !['wow', 'filmarte'].includes(m.auto));
  const a = {...tone};
  if (!facesMode(mode)) return { a, masks: manual };
  const valid = (faces || []).filter(f =>
    [f.x, f.y, f.w, f.h].every(Number.isFinite) && f.w >= .03 && f.h >= .03 &&
    f.x >= 0 && f.y >= 0 && f.x + f.w <= 1.01 && f.y + f.h <= 1.01
  ).sort((a,b) => b.w - a.w);
  const main = valid.filter(f => f.w >= valid[0].w * .48).slice(0, 6);
  const measured = main.map(f => ({ f, l: luminance(f.x + f.w*.3, f.y + f.h*.24, f.w*.4, f.h*.48) }))
    .filter(p => Number.isFinite(p.l) && p.l >= 0 && p.l <= 1);
  // Si las caras ya vienen claras, limitar la subida global antes de agregar luz localizada.
  if (measured.length) {
    const max = Math.max(...measured.map(p => p.l));
    const cap = Math.log2(lin(.78) / Math.max(lin(max), .0001));
    a.exp = roundEV(clamp(Math.min(a.exp, cap), -.65, .65));
    if (max > .76) { a.hi = Math.min(a.hi, -28); a.wh = Math.min(a.wh, -3); }
  }
  const masks = [...manual];
  for (const {f, l} of measured) {
    if (masks.length >= 8) break;
    const predicted = srgb(lin(l) * 2 ** a.exp);
    const ev = roundEV(clamp(Math.log2(lin(.59) / Math.max(lin(predicted), .0001)) * .34, -.32, .36));
    if (Math.abs(ev) < .05) continue;
    const x = f.x + f.w/2, y = Math.min(.98, f.y + f.h*.95);
    // Evitar sumar dos focos sobre una misma persona (detecciones muy cercanas).
    if (masks.some(m => m.auto === 'filmarte' && Math.hypot(m.x-x,m.y-y) < Math.max(f.w*.75,.035))) continue;
    masks.push({ kind: 'radial', x, y, w: Math.min(.38, f.w*1.32), h: Math.min(.48, f.h*2.2),
      rotation: 0, feather: .72, lockCircle: false, auto: 'filmarte',
      tone: { exp: ev, sat: -5, vib: ev > 0 ? 3 : 0 } });
  }
  return { a, masks };
}
