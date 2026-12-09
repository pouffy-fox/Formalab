/**
 * Import SVG (phase 5) : formes remplies (path, rect, circle, ellipse, polygon, polyline) → contours 2D → formes avec trous.
 * Pas de dépendance, pas de DOM (testable sous Node). Limites assumées (voir KNOWN_ISSUES) : traits (stroke) sans remplissage ignorés,
 * <use>/dégradés/texte SVG/CSS externe non gérés, règle de remplissage pair-impair, courbes aplaties en segments.
 */
import type { Vec2 } from '../geometry/triangulate';
import type { Shape2D } from './extrude';
import { groupContours } from './extrude';

type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];
const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const apply = (m: M, p: Vec2): Vec2 => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];

function parseTransform(s: string | undefined): M {
  let m = ID;
  if (!s) return m;
  for (const t of s.matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const a = t[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (a.some((x) => !Number.isFinite(x))) continue;
    let n: M = ID;
    if (t[1] === 'matrix' && a.length === 6) n = a as M;
    else if (t[1] === 'translate') n = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (t[1] === 'scale') n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (t[1] === 'rotate') {
      const r = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
      n = [c, sn, -sn, c, 0, 0];
      if (a.length === 3) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
    } else if (t[1] === 'skewX') n = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (t[1] === 'skewY') n = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}

const CURVE_STEPS = 14;

function arcPoints(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: number, fs: number, x2: number, y2: number): Vec2[] {
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dth > 0) dth -= 2 * Math.PI;
  if (fs && dth < 0) dth += 2 * Math.PI;
  const n = Math.max(8, Math.ceil((Math.abs(dth) / (2 * Math.PI)) * 48));
  const out: Vec2[] = [];
  for (let i = 1; i <= n; i++) {
    const t = th1 + (dth * i) / n;
    out.push([c * rx * Math.cos(t) - s * ry * Math.sin(t) + cx, s * rx * Math.cos(t) + c * ry * Math.sin(t) + cy]);
  }
  return out;
}

/** Sous-chemins (polylignes, fermés ou non) d'un attribut `d`. */
export function parsePathData(d: string): { pts: Vec2[]; closed: boolean }[] {
  const subs: { pts: Vec2[]; closed: boolean }[] = [];
  let i = 0;
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const num = (): number => {
    skip();
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
    if (!m) throw new Error('Chemin SVG illisible près de « ' + d.slice(i, i + 12) + ' ».');
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const flag = (): number => { skip(); const c = d[i++]; if (c !== '0' && c !== '1') throw new Error('Drapeau d’arc SVG invalide.'); return +c; };
  let cur: Vec2 = [0, 0], start: Vec2 = [0, 0], lastC: Vec2 | null = null, lastQ: Vec2 | null = null;
  let sub: { pts: Vec2[]; closed: boolean } | null = null;
  let cmd = '';
  const begin = (p: Vec2) => { sub = { pts: [p], closed: false }; subs.push(sub); cur = p; start = p; };
  const push = (p: Vec2) => { if (!sub) begin(cur); sub!.pts.push(p); cur = p; };
  while (true) {
    skip();
    if (i >= d.length) break;
    if (/[A-Za-z]/.test(d[i])) cmd = d[i++];
    else if (!cmd) throw new Error('Chemin SVG invalide : commande manquante.');
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? cur[0] : 0, oy = rel ? cur[1] : 0;
    if (C === 'Z') { if (sub) { (sub as { closed: boolean }).closed = true; } cur = start; sub = null; lastC = lastQ = null; continue; }
    if (C === 'M') { const p: Vec2 = [num() + ox, num() + oy]; begin(p); cmd = rel ? 'l' : 'L'; lastC = lastQ = null; }
    else if (C === 'L') { push([num() + ox, num() + oy]); lastC = lastQ = null; }
    else if (C === 'H') { push([num() + ox, cur[1]]); lastC = lastQ = null; }
    else if (C === 'V') { push([cur[0], num() + oy]); lastC = lastQ = null; }
    else if (C === 'C' || C === 'S') {
      const p0 = cur;
      let c1: Vec2;
      if (C === 'C') c1 = [num() + ox, num() + oy];
      else c1 = lastC ? [2 * cur[0] - lastC[0], 2 * cur[1] - lastC[1]] : cur;
      const c2: Vec2 = [num() + ox, num() + oy], e: Vec2 = [num() + ox, num() + oy];
      for (let k = 1; k <= CURVE_STEPS; k++) {
        const t = k / CURVE_STEPS, u = 1 - t;
        push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * e[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * e[1]]);
      }
      lastC = c2; lastQ = null;
    } else if (C === 'Q' || C === 'T') {
      const p0 = cur;
      let c1: Vec2;
      if (C === 'Q') c1 = [num() + ox, num() + oy];
      else c1 = lastQ ? [2 * cur[0] - lastQ[0], 2 * cur[1] - lastQ[1]] : cur;
      const e: Vec2 = [num() + ox, num() + oy];
      for (let k = 1; k <= CURVE_STEPS; k++) {
        const t = k / CURVE_STEPS, u = 1 - t;
        push([u * u * p0[0] + 2 * u * t * c1[0] + t * t * e[0], u * u * p0[1] + 2 * u * t * c1[1] + t * t * e[1]]);
      }
      lastQ = c1; lastC = null;
    } else if (C === 'A') {
      const rx = num(), ry = num(), rot = num(), fa = flag(), fs = flag();
      const e: Vec2 = [num() + ox, num() + oy];
      for (const p of arcPoints(cur[0], cur[1], rx, ry, rot, fa, fs, e[0], e[1])) push(p);
      lastC = lastQ = null;
    } else throw new Error('Commande de chemin SVG non reconnue : ' + cmd);
  }
  return subs;
}

export interface SvgImport { shapes: Shape2D[]; warnings: string[]; width: number; height: number }

const attrs = (s: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = m[2] ?? m[3];
  const st = o.style;
  if (st) for (const kv of st.split(';')) { const [k, v] = kv.split(':'); if (k && v) o[k.trim()] = v.trim(); }
  return o;
};
const f = (v: string | undefined, d = 0) => { const n = parseFloat(v ?? ''); return Number.isFinite(n) ? n : d; };

/** Convertit un SVG en formes 2D à l'échelle voulue (largeur finale en mm), axe Y vers le haut. */
export function importSvg(text: string, targetWidthMm: number): SvgImport {
  if (!/<svg[\s>]/i.test(text)) throw new Error('Ce fichier n’est pas un SVG (balise <svg> introuvable).');
  if (text.length > 5_000_000) throw new Error('Fichier SVG trop volumineux (5 Mo maximum).');
  const warnings: string[] = [];
  const closedContours: Vec2[][] = [];
  const stack: { name: string; m: M; skip: boolean }[] = [{ name: '#', m: ID, skip: false }];
  let strokeOnly = 0, unsupported = new Set<string>(), openIgnored = 0;
  const clean = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  for (const t of clean.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const [, close, name, rest, selfClose] = t;
    const lname = name.toLowerCase();
    if (close) { if (stack.length > 1 && stack[stack.length - 1].name === lname) stack.pop(); continue; }
    const a = attrs(rest);
    const parent = stack[stack.length - 1];
    let m = mul(parent.m, parseTransform(a.transform));
    const skip = parent.skip || ['defs', 'clippath', 'mask', 'symbol', 'marker', 'pattern', 'metadata', 'title', 'desc', 'style'].includes(lname);
    if (lname === 'svg' && stack.length === 1) {
      // viewBox → coordonnées utilisateur (origine du viewBox ramenée à 0)
      const vb = (a.viewBox ?? '').split(/[\s,]+/).map(Number);
      if (vb.length === 4 && vb.every(Number.isFinite)) m = mul(m, [1, 0, 0, 1, -vb[0], -vb[1]]);
    }
    if (!selfClose) stack.push({ name: lname, m, skip });
    if (skip) continue;
    const fillNone = (a.fill ?? '').toLowerCase() === 'none';
    const hasFill = !fillNone;
    const shapePts: { pts: Vec2[]; closed: boolean }[] = [];
    try {
      if (lname === 'path' && a.d) shapePts.push(...parsePathData(a.d));
      else if (lname === 'rect') {
        const x = f(a.x), y = f(a.y), w = f(a.width), h = f(a.height);
        if (w > 0 && h > 0) shapePts.push({ pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true });
      } else if (lname === 'circle' || lname === 'ellipse') {
        const rx = f(lname === 'circle' ? a.r : a.rx), ry = f(lname === 'circle' ? a.r : a.ry), cx = f(a.cx), cy = f(a.cy);
        if (rx > 0 && ry > 0) shapePts.push({ pts: Array.from({ length: 64 }, (_, i) => [cx + rx * Math.cos((i / 64) * 2 * Math.PI), cy + ry * Math.sin((i / 64) * 2 * Math.PI)] as Vec2), closed: true });
      } else if (lname === 'polygon' || lname === 'polyline') {
        const n = (a.points ?? '').split(/[\s,]+/).filter(Boolean).map(Number);
        const pts: Vec2[] = [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
        if (pts.length >= 3) shapePts.push({ pts, closed: lname === 'polygon' });
      } else if (['use', 'image', 'text', 'line', 'linearGradient', 'radialGradient'].includes(lname) || lname === 'lineargradient' || lname === 'radialgradient') unsupported.add(lname);
    } catch (e) { throw new Error((e as Error).message); }
    for (const sp of shapePts) {
      if (!hasFill) { strokeOnly++; continue; }
      if (sp.pts.length < 3) { openIgnored++; continue; }
      closedContours.push(sp.pts.map((p) => apply(m, p)));
    }
  }
  if (strokeOnly) warnings.push(`${strokeOnly} contour(s) sans remplissage (traits seulement) ignoré(s) : un trait n’a pas d’épaisseur imprimable. Convertis-le en forme (« Objet en chemin » dans Inkscape).`);
  if (openIgnored) warnings.push(`${openIgnored} segment(s) isolé(s) ignoré(s).`);
  if (unsupported.size) warnings.push(`Éléments non pris en charge et ignorés : ${[...unsupported].join(', ')}.`);
  if (!closedContours.length) throw new Error('Aucune forme remplie trouvée dans ce SVG.');
  // Y vers le haut + mise à l'échelle
  const flipped = closedContours.map((c) => c.map((p): Vec2 => [p[0], -p[1]]));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const c of flipped) for (const p of c) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const w = x1 - x0;
  if (!(w > 0)) throw new Error('Le dessin SVG a une largeur nulle.');
  const k = targetWidthMm / w;
  const scaled = flipped.map((c) => c.map((p): Vec2 => [(p[0] - x0) * k, (p[1] - y0) * k]));
  const shapes = groupContours(scaled);
  if (!shapes.length) throw new Error('Aucune forme exploitable dans ce SVG.');
  return { shapes, warnings, width: targetWidthMm, height: (y1 - y0) * k };
}
