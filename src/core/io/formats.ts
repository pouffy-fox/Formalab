/** Formats d'export supplémentaires (phase 5) : OBJ (texte) et 3MF (ZIP + XML). Unités : millimètres, Z vers le haut. */
import type { Mesh } from '../geometry/mesh';
import { zipStore } from './zip';

const fmt = (n: number) => (Math.round(n * 1e5) / 1e5).toString();

export function toOBJ(meshes: { name: string; mesh: Mesh }[]): string {
  const lines = ['# FormaLab 3D - unites : mm - axe Z vers le haut'];
  let base = 1;
  for (const { name, mesh } of meshes) {
    lines.push(`o ${name.replace(/[^\w.-]+/g, '_') || 'objet'}`);
    const p = mesh.positions;
    for (let i = 0; i < p.length; i += 3) lines.push(`v ${fmt(p[i])} ${fmt(p[i + 1])} ${fmt(p[i + 2])}`);
    const ix = mesh.indices;
    for (let i = 0; i < ix.length; i += 3) lines.push(`f ${ix[i] + base} ${ix[i + 1] + base} ${ix[i + 2] + base}`);
    base += p.length / 3;
  }
  return lines.join('\n') + '\n';
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!));

/** 3MF : chaque objet reste un objet distinct (non fusionné), exprimé en millimètres. */
export function to3MF(meshes: { name: string; mesh: Mesh }[], title = 'FormaLab 3D'): Uint8Array {
  const enc = new TextEncoder();
  const objs: string[] = [];
  const items: string[] = [];
  meshes.forEach(({ name, mesh }, k) => {
    const id = k + 1;
    const v: string[] = [];
    for (let i = 0; i < mesh.positions.length; i += 3) v.push(`<vertex x="${fmt(mesh.positions[i])}" y="${fmt(mesh.positions[i + 1])}" z="${fmt(mesh.positions[i + 2])}"/>`);
    const t: string[] = [];
    for (let i = 0; i < mesh.indices.length; i += 3) t.push(`<triangle v1="${mesh.indices[i]}" v2="${mesh.indices[i + 1]}" v3="${mesh.indices[i + 2]}"/>`);
    objs.push(`<object id="${id}" name="${esc(name)}" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object>`);
    items.push(`<item objectid="${id}"/>`);
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="fr-FR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">` +
    `<metadata name="Title">${esc(title)}</metadata><metadata name="Application">FormaLab 3D</metadata>` +
    `<resources>${objs.join('')}</resources><build>${items.join('')}</build></model>`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipStore([
    { name: '[Content_Types].xml', data: enc.encode(types) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: '3D/3dmodel.model', data: enc.encode(model) },
  ]);
}
