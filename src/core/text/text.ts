/** Texte en relief (phase 5) : contours de la police intégrée (DejaVu Sans Bold) → extrusion. Fonctionne hors ligne. */
import type { Mesh } from '../geometry/mesh';
import type { Vec2 } from '../geometry/triangulate';
import type { Shape2D } from '../profile/extrude';
import { centerXY, extrudeShapes, groupContours } from '../profile/extrude';
import { FONT_DATA } from './fontData';

export interface TextOptions {
  text: string;
  /** Hauteur des majuscules (mm). */
  size: number;
  /** Épaisseur du relief (mm). */
  depth: number;
  /** Espacement supplémentaire entre lettres (mm). */
  spacing?: number;
  align?: 'left' | 'center' | 'right';
}
export const TEXT_LIMITS = { maxChars: 120, minSize: 3, maxSize: 120, minDepth: 0.4, maxDepth: 50 };
export const SUPPORTED_CHARS = Object.keys(FONT_DATA.glyphs).join('');

export function missingChars(text: string): string[] {
  return [...new Set([...text].filter((c) => c !== '\n' && !FONT_DATA.glyphs[c]))];
}

export function cleanTextOptions(o: TextOptions): Required<TextOptions> {
  const n = (v: number, lo: number, hi: number, d: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return {
    text: String(o.text ?? '').replace(/\r/g, '').slice(0, TEXT_LIMITS.maxChars),
    size: n(o.size, TEXT_LIMITS.minSize, TEXT_LIMITS.maxSize, 10),
    depth: n(o.depth, TEXT_LIMITS.minDepth, TEXT_LIMITS.maxDepth, 2),
    spacing: n(o.spacing ?? 0, -2, 20, 0),
    align: o.align ?? 'center',
  };
}

export function buildText(opts: TextOptions): { mesh: Mesh; missing: string[]; width: number; height: number } {
  const o = cleanTextOptions(opts);
  if (!o.text.replace(/[\s]/g, '')) throw new Error('Écris au moins une lettre.');
  const k = o.size / FONT_DATA.cap;
  const lines = o.text.split('\n');
  const lineH = o.size * 1.6;
  const widthOf = (l: string) => [...l].reduce((w, c) => w + (FONT_DATA.glyphs[c]?.w ?? FONT_DATA.glyphs['?'].w) * k + o.spacing, 0) - o.spacing;
  const maxW = Math.max(...lines.map(widthOf));
  const shapes: Shape2D[] = [];
  lines.forEach((l, li) => {
    let x = o.align === 'left' ? 0 : o.align === 'center' ? (maxW - widthOf(l)) / 2 : maxW - widthOf(l);
    const y0 = -li * lineH;
    for (const c of l) {
      const g = FONT_DATA.glyphs[c] ?? FONT_DATA.glyphs['?'];
      // chaque glyphe est regroupé séparément : un trou d'une lettre n'appartient jamais à une autre
      const cs: Vec2[][] = g.c.map((flat) => { const p: Vec2[] = []; for (let i = 0; i < flat.length; i += 2) p.push([x + flat[i] * k, y0 + flat[i + 1] * k]); return p; });
      shapes.push(...groupContours(cs));
      x += g.w * k + o.spacing;
    }
  });
  if (!shapes.length) throw new Error('Aucun caractère affichable dans ce texte.');
  const mesh = centerXY(extrudeShapes(shapes, o.depth));
  return { mesh, missing: missingChars(o.text), width: maxW, height: (lines.length - 1) * lineH + o.size };
}
