// Marca de agua propia de cada usuario, para las fotos que se suben a redes.
// La app no trae ninguna marca: cada cuenta carga la suya y queda guardada solo en su
// IndexedDB (revelado-dc:<uuid>). Nunca se sube a la nube ni la ve otra cuenta.
import * as store from './store.js';

export const POSITIONS = {
  br: 'Abajo a la derecha', bc: 'Abajo al centro', bl: 'Abajo a la izquierda',
  mr: 'Al medio, a la derecha', cc: 'Al centro', ml: 'Al medio, a la izquierda',
  tr: 'Arriba a la derecha', tc: 'Arriba al centro', tl: 'Arriba a la izquierda',
};
const ANCHOR = { br: [1, 1], bc: [.5, 1], bl: [0, 1], mr: [1, .5], cc: [.5, .5], ml: [0, .5], tr: [1, 0], tc: [.5, 0], tl: [0, 0] };

export const WM = {
  img: null, url: null,
  // size = ancho de la marca en % del lado corto de la foto (así queda igual en verticales y horizontales)
  cfg: { size: 30, opacity: 90, pos: 'br' },
};

export async function loadWatermark() {
  const cfg = await store.get('wm:cfg');
  if (cfg && typeof cfg === 'object') {
    if (Number.isFinite(cfg.size)) WM.cfg.size = clamp(cfg.size, 8, 80);
    if (Number.isFinite(cfg.opacity)) WM.cfg.opacity = clamp(cfg.opacity, 10, 100);
    if (ANCHOR[cfg.pos]) WM.cfg.pos = cfg.pos;
  }
  const blob = await store.get('wm:img');
  if (blob instanceof Blob) { try { await useBlob(blob); } catch { /* archivo dañado: queda sin marca */ } }
}

export function saveCfg() { store.set('wm:cfg', { ...WM.cfg }); }

async function useBlob(blob) {
  const img = await createImageBitmap(blob);
  WM.img?.close?.();
  if (WM.url) URL.revokeObjectURL(WM.url);
  WM.img = img; WM.url = URL.createObjectURL(blob);
}

// Carga un PNG/WebP, le saca los bordes vacíos (transparentes) y lo guarda en la cuenta.
// Devuelve { transparent } para avisar si la imagen no tiene fondo transparente.
export async function setWatermarkFile(file) {
  if (!file || !/^image\/(png|webp)$/.test(file.type)) throw new Error('Tiene que ser un PNG con fondo transparente');
  if (file.size > 15e6) throw new Error('El archivo es muy pesado (máximo 15 MB)');
  const bmp = await createImageBitmap(file);
  if (bmp.width < 20 || bmp.height < 8) { bmp.close(); throw new Error('La imagen es demasiado chica'); }
  const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
  g.drawImage(bmp, 0, 0); bmp.close();
  const { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, opaque = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = data[(y * w + x) * 4 + 3];
    if (a > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (a > 250) opaque++;
  }
  if (x1 < 0) throw new Error('La imagen está vacía (toda transparente)');
  const transparent = opaque < w * h * .97;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  const out = new OffscreenCanvas(cw, ch);
  out.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, cw, ch);
  const blob = await out.convertToBlob({ type: 'image/png' });
  await useBlob(blob);
  await store.set('wm:img', blob);
  return { transparent };
}

export async function clearWatermark() {
  WM.img?.close?.(); WM.img = null;
  if (WM.url) URL.revokeObjectURL(WM.url); WM.url = null;
  await store.del('wm:img');
}

// Rectángulo de la marca dentro de una foto de W×H (en las mismas unidades que W y H).
// over = ajustes propios de esa foto, o null: { x, y } centro de la marca en fracciones del
// ancho/alto, { size } y { opacity }. Lo que no tenga la foto sale de la configuración general.
export function markSize(over) { return over && Number.isFinite(over.size) ? over.size : WM.cfg.size; }
export function markOpacity(over) { return over && Number.isFinite(over.opacity) ? over.opacity : WM.cfg.opacity; }
export function markRect(W, H, over) {
  const img = WM.img; if (!img) return null;
  const short = Math.min(W, H);
  let w = short * markSize(over) / 100, h = w * img.height / img.width;
  if (w > W * .96) { w = W * .96; h = w * img.height / img.width; }
  if (h > H * .96) { h = H * .96; w = h * img.width / img.height; }
  const m = short * .035;
  let cx, cy;
  if (over && Number.isFinite(over.x) && Number.isFinite(over.y)) { cx = over.x * W; cy = over.y * H; }
  else {
    const [ax, ay] = ANCHOR[WM.cfg.pos] || ANCHOR.br;
    cx = m + w / 2 + ax * Math.max(0, W - 2 * m - w);
    cy = m + h / 2 + ay * Math.max(0, H - 2 * m - h);
  }
  cx = clamp(cx, w / 2, W - w / 2); cy = clamp(cy, h / 2, H - h / 2);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function drawMark(ctx, W, H, over) {
  const r = markRect(W, H, over); if (!r) return;
  ctx.save();
  ctx.globalAlpha = markOpacity(over) / 100;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(WM.img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

// Zona que muestra Instagram en el feed con el recorte vertical 4:5 (centrado).
export function instagramRect(W, H) {
  const a = 4 / 5;
  if (W / H > a) { const w = H * a; return { x: (W - w) / 2, y: 0, w, h: H }; }
  const h = W / a; return { x: 0, y: (H - h) / 2, w: W, h };
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
