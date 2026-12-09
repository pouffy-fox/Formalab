import type { Vec3 } from '../math/vec3';
import { round } from '../math/vec3';
import type { ShapeType } from '../geometry/shapes';
import { sanitizeParams } from '../geometry/shapes';
import { bboxCenter, isEmptyBBox, meshBBox } from '../geometry/mesh';
import type { Mesh } from '../geometry/mesh';
import type { BooleanEngine, BooleanOp } from '../geometry/boolean';
import { BOOLEAN_LABELS, runBoolean } from '../geometry/boolean';
import { objectWorldMesh } from '../project/scene';
import { translateMesh } from '../geometry/mesh';
import type { MeshRecipe, MeshObject, PrimitiveObject, ProjectDoc, SceneObject, Transform } from '../project/model';
import { PALETTE, createPrimitive, uid } from '../project/model';
import { eulerDegFromRotation, multiply, rotationEulerDeg, scaling } from '../math/mat4';
import { objectWorldBBox, objectsBBox } from '../project/scene';
import type { GuidedPart } from '../guided/templates';
import { GUIDED_TEMPLATES, buildTemplate, sanitizeValues } from '../guided/templates';
import type { GuidedInstance } from '../project/model';
import { applyRegeneration, partKeys, planRegeneration } from '../guided/regenerate';
import type { RegenPlan } from '../guided/regenerate';
import type { PrintFix } from '../print/checks';
import { applyPrintFix } from '../print/fixes';
import type { PrinterProfile } from '../printers/profiles';

export type ToolMode = 'move' | 'rotate' | 'scale';

export interface HistoryEntry {
  label: string;
  doc: ProjectDoc;
  selection: string[];
  at: number;
}

export interface EditorState {
  doc: ProjectDoc;
  selection: string[];
  tool: ToolMode;
  /** Version incrémentée à chaque modification du document (pour la sauvegarde auto). */
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  /** Étiquettes de l'historique : passé (du plus ancien au plus récent) + futur. */
  past: { label: string; at: number }[];
  future: { label: string; at: number }[];
  interacting: boolean;
}

const MAX_HISTORY = 150;
type Listener = () => void;

/**
 * État de l'éditeur, indépendant de l'interface (testable sans navigateur).
 * Le document est immuable : chaque opération produit un nouveau document,
 * ce qui rend Annuler/Rétablir simple et fiable.
 */
export class EditorStore {
  private state: EditorState;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<Listener>();
  private interactionStart: HistoryEntry | null = null;
  private clipboard: SceneObject[] = [];
  private counter = 0;

  constructor(doc: ProjectDoc) {
    this.state = this.makeState(doc, [], 'move', 0, false);
    this.counter = doc.objects.length;
  }

  private makeState(doc: ProjectDoc, selection: string[], tool: ToolMode, revision: number, interacting: boolean): EditorState {
    return {
      doc, selection, tool, revision, interacting,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      past: this.undoStack.map((e) => ({ label: e.label, at: e.at })),
      future: this.redoStack.map((e) => ({ label: e.label, at: e.at })).reverse(),
    };
  }

  getState = (): EditorState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private emit(patch: Partial<Pick<EditorState, 'doc' | 'selection' | 'tool' | 'interacting'>>, docChanged: boolean) {
    const s = this.state;
    const doc = patch.doc ?? s.doc;
    const ids = new Set(doc.objects.map((o) => o.id));
    const selection = (patch.selection ?? s.selection).filter((id) => ids.has(id));
    this.state = this.makeState(doc, selection, patch.tool ?? s.tool, s.revision + (docChanged ? 1 : 0), patch.interacting ?? s.interacting);
    this.listeners.forEach((l) => l());
  }

  /** Applique une modification enregistrée dans l'historique. */
  commit(label: string, next: ProjectDoc, selection?: string[]) {
    if (next === this.state.doc) return;
    this.undoStack.push({ label, doc: this.state.doc, selection: this.state.selection, at: Date.now() });
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
    this.emit({ doc: next, selection }, true);
  }

  // ---------- Interactions continues (glisser une poignée) ----------
  beginInteraction(label: string) {
    this.interactionStart = { label, doc: this.state.doc, selection: this.state.selection, at: Date.now() };
    this.emit({ interacting: true }, false);
  }
  /** Mise à jour pendant le glisser : pas d'entrée d'historique. */
  previewDoc(next: ProjectDoc) {
    this.emit({ doc: next }, false);
  }
  endInteraction() {
    const start = this.interactionStart;
    this.interactionStart = null;
    if (start && start.doc !== this.state.doc) {
      this.undoStack.push({ ...start, at: Date.now() });
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
      this.emit({ interacting: false }, true);
    } else {
      this.emit({ interacting: false }, false);
    }
  }
  cancelInteraction() {
    const start = this.interactionStart;
    this.interactionStart = null;
    this.emit({ doc: start?.doc ?? this.state.doc, interacting: false }, false);
  }

  // ---------- Historique ----------
  undo() {
    const e = this.undoStack.pop();
    if (!e) return;
    this.redoStack.push({ label: e.label, doc: this.state.doc, selection: this.state.selection, at: e.at });
    this.emit({ doc: e.doc, selection: e.selection }, true);
  }
  redo() {
    const e = this.redoStack.pop();
    if (!e) return;
    this.undoStack.push({ label: e.label, doc: this.state.doc, selection: this.state.selection, at: e.at });
    this.emit({ doc: e.doc, selection: e.selection }, true);
  }
  /** Revient à l'état situé juste après l'étape n° index du passé (-1 = état initial). */
  jumpTo(pastIndex: number) {
    while (this.undoStack.length - 1 > pastIndex && this.undoStack.length) this.undo();
  }
  redoTo(futureCount: number) {
    for (let i = 0; i < futureCount; i++) this.redo();
  }

  // ---------- Sélection et outil ----------
  select(ids: string[], mode: 'replace' | 'toggle' | 'add' = 'replace') {
    let sel: string[];
    if (mode === 'replace') sel = ids;
    else if (mode === 'add') sel = Array.from(new Set([...this.state.selection, ...ids]));
    else {
      const cur = new Set(this.state.selection);
      ids.forEach((id) => (cur.has(id) ? cur.delete(id) : cur.add(id)));
      sel = Array.from(cur);
    }
    this.emit({ selection: sel }, false);
  }
  selectAll() {
    this.select(this.state.doc.objects.filter((o) => o.visible).map((o) => o.id));
  }
  setTool(tool: ToolMode) {
    this.emit({ tool }, false);
  }

  get selectedObjects(): SceneObject[] {
    const sel = new Set(this.state.selection);
    return this.state.doc.objects.filter((o) => sel.has(o.id));
  }
  getObject(id: string) {
    return this.state.doc.objects.find((o) => o.id === id);
  }

  // ---------- Opérations ----------
  private mapObjects(ids: Set<string>, fn: (o: SceneObject) => SceneObject, includeLocked = false): ProjectDoc {
    let changed = false;
    const objects = this.state.doc.objects.map((o) => {
      if (!ids.has(o.id) || (o.locked && !includeLocked)) return o;
      const n = fn(o);
      if (n !== o) changed = true;
      return n;
    });
    return changed ? { ...this.state.doc, objects } : this.state.doc;
  }

  addShape(shape: ShapeType, overrides: Partial<PrimitiveObject> = {}): string {
    this.counter++;
    let obj: SceneObject = createPrimitive(shape, this.counter, overrides);
    obj = dropObjectToPlate(obj);
    if (!overrides.transform) obj = placeInFreeSpot(obj, this.state.doc.objects);
    this.commit(`Ajout : ${obj.name}`, { ...this.state.doc, objects: [...this.state.doc.objects, obj] }, [obj.id]);
    return obj.id;
  }

  /** Correction automatique issue de la vérification avant impression : une seule entrée d'historique, annulable. */
  applyFix(fix: PrintFix, printer: PrinterProfile): boolean {
    const next = applyPrintFix(this.state.doc, fix, printer);
    if (!next) return false;
    this.commit(`Correction : ${fix.label}`, next, fix.objectIds);
    return true;
  }

  /**
   * Ajoute un assemblage de formes (assistant de création guidée) en UNE entrée d'historique.
   * L'assemblage est posé sur le plateau et centré ; s'il y a déjà des objets, il est placé à leur droite.
   */
  addParts(parts: GuidedPart[], label: string, meta?: { templateId: string; values: Record<string, number> }): string[] {
    if (!parts.length) return [];
    let objs: SceneObject[] = parts.map((p) => {
      this.counter++;
      return createPrimitive(p.shape, this.counter, {
        name: p.name, params: sanitizeParams(p.shape, p.params),
        transform: { position: p.position, rotation: p.rotation ?? [0, 0, 0], scale: [1, 1, 1] },
      });
    });
    const bb = objectsBBox(objs);
    const existing = this.state.doc.objects;
    const dx = existing.length ? objectsBBox(existing).max[0] + 10 - bb.min[0] : -(bb.min[0] + bb.max[0]) / 2;
    const dy = existing.length ? 0 : -(bb.min[1] + bb.max[1]) / 2;
    objs = objs.map((o) => translateObject(o, [dx, dy, -bb.min[2]]));
    let guided = this.state.doc.guided;
    if (meta) {
      const keys = partKeys(parts);
      const fb = objectsBBox(objs);
      const inst: GuidedInstance = {
        id: uid(), templateId: meta.templateId, values: { ...meta.values },
        center: [(fb.min[0] + fb.max[0]) / 2, (fb.min[1] + fb.max[1]) / 2],
        parts: objs.map((o, i) => {
          const p = o as PrimitiveObject;
          return { key: keys[i], objectId: p.id, shape: p.shape, params: { ...p.params }, position: [...p.transform.position] as Vec3, rotation: [...p.transform.rotation] as Vec3, scale: [...p.transform.scale] as Vec3 };
        }),
      };
      guided = [...(guided ?? []), inst];
    }
    this.commit(label, { ...this.state.doc, objects: [...existing, ...objs], ...(guided ? { guided } : {}) }, objs.map((o) => o.id));
    return objs.map((o) => o.id);
  }

  /** Assemblage d'assistant auquel appartient un objet (null si aucun). */
  guidedOf(objectId: string): GuidedInstance | null {
    return this.state.doc.guided?.find((g) => g.parts.some((p) => p.objectId === objectId)) ?? null;
  }

  /** Aperçu (sans rien modifier) de ce que ferait la régénération avec ces réponses. */
  planGuided(guidedId: string, values: Record<string, number>): RegenPlan | null {
    const inst = this.state.doc.guided?.find((g) => g.id === guidedId);
    const t = inst && GUIDED_TEMPLATES.find((x) => x.id === inst.templateId);
    if (!inst || !t) return null;
    return planRegeneration(this.state.doc, inst, buildTemplate(t, values));
  }

  /** Régénère l'assemblage avec de nouvelles réponses : UNE entrée d'historique (annulable). */
  regenerateGuided(guidedId: string, rawValues: Record<string, unknown>, mode: 'preserve' | 'overwrite'): RegenPlan | null {
    const inst = this.state.doc.guided?.find((g) => g.id === guidedId);
    const t = inst && GUIDED_TEMPLATES.find((x) => x.id === inst.templateId);
    if (!inst || !t) return null;
    const values = sanitizeValues(t, rawValues);
    const parts = buildTemplate(t, values);
    const plan = planRegeneration(this.state.doc, inst, parts);
    const r = applyRegeneration(this.state.doc, inst, values, parts, mode, () => ++this.counter);
    this.commit(`Assistant « ${t.title} » : régénération`, r.doc, r.ids);
    return plan;
  }

  updateTransform(id: string, patch: Partial<Transform>, label = 'Transformation') {
    const doc = this.mapObjects(new Set([id]), (o) => ({ ...o, transform: cleanTransform({ ...o.transform, ...patch }) }));
    this.commit(label, doc);
  }

  updateParams(id: string, patch: Record<string, number>, keepOnPlate = true) {
    const doc = this.mapObjects(new Set([id]), (o) => {
      if (o.kind !== 'primitive') return o; // un maillage importé n'a pas de paramètres
      const before = objectWorldBBox(o);
      let n: SceneObject = { ...o, params: sanitizeParams(o.shape, { ...o.params, ...patch }) };
      // La base de l'objet reste à la même hauteur (comportement attendu : il « grandit » vers le haut).
      if (keepOnPlate && !isEmptyBBox(before)) {
        const after = objectWorldBBox(n);
        const dz = before.min[2] - after.min[2];
        n = { ...n, transform: { ...n.transform, position: [n.transform.position[0], n.transform.position[1], round(n.transform.position[2] + dz, 4)] } };
      }
      return n;
    });
    this.commit('Dimensions modifiées', doc);
  }

  rename(id: string, name: string) {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    this.commit('Renommage', this.mapObjects(new Set([id]), (o) => (o.name === clean ? o : { ...o, name: clean }), true));
  }

  setColor(ids: string[], color: string) {
    this.commit('Couleur', this.mapObjects(new Set(ids), (o) => (o.color === color ? o : { ...o, color }), true));
  }

  setVisible(ids: string[], visible: boolean) {
    const doc = this.mapObjects(new Set(ids), (o) => (o.visible === visible ? o : { ...o, visible }), true);
    this.commit(visible ? 'Afficher' : 'Masquer', doc, visible ? undefined : this.state.selection.filter((id) => !ids.includes(id)));
  }

  setLocked(ids: string[], locked: boolean) {
    this.commit(locked ? 'Verrouiller' : 'Déverrouiller',
      this.mapObjects(new Set(ids), (o) => (o.locked === locked ? o : { ...o, locked }), true));
  }

  deleteSelected() {
    const sel = new Set(this.selectedObjects.filter((o) => !o.locked).map((o) => o.id));
    if (!sel.size) return;
    this.commit(sel.size > 1 ? `Suppression de ${sel.size} objets` : 'Suppression',
      { ...this.state.doc, objects: this.state.doc.objects.filter((o) => !sel.has(o.id)) }, []);
  }

  private cloneObjects(src: SceneObject[], offset: Vec3): SceneObject[] {
    return src.map((o) => {
      this.counter++;
      const p = o.transform.position;
      // Le maillage d'un objet importé est partagé (immuable) : seule la transformation est copiée.
      const base = o.kind === 'mesh' ? { ...o, mesh: o.mesh } : structuredClone(o);
      return {
        ...base,
        id: uid(),
        name: copyName(o.name),
        locked: false,
        transform: { ...structuredClone(o.transform), position: [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]] as Vec3 },
      };
    });
  }

  duplicateSelected(offset: Vec3 = [10, 10, 0]) {
    const src = this.selectedObjects;
    if (!src.length) return;
    const clones = this.cloneObjects(src, offset);
    this.commit('Duplication', { ...this.state.doc, objects: [...this.state.doc.objects, ...clones] }, clones.map((c) => c.id));
  }

  copy() {
    this.clipboard = this.selectedObjects.map((o) => ({ ...o, transform: structuredClone(o.transform) }));
    return this.clipboard.length;
  }
  get hasClipboard() { return this.clipboard.length > 0; }
  paste() {
    if (!this.clipboard.length) return;
    const clones = this.cloneObjects(this.clipboard, [10, 10, 0]);
    this.clipboard = clones; // collages successifs décalés
    this.commit('Coller', { ...this.state.doc, objects: [...this.state.doc.objects, ...clones] }, clones.map((c) => c.id));
  }

  dropSelectedToPlate() {
    const ids = new Set(this.state.selection);
    this.commit('Posé sur le plateau', this.mapObjects(ids, dropObjectToPlate));
  }

  /** Centre la sélection (dans son ensemble) au milieu du plateau, en X et Y. */
  centerSelectedOnPlate() {
    const objs = this.selectedObjects.filter((o) => !o.locked);
    if (!objs.length) return;
    const c = bboxCenter(objectsBBox(objs));
    const ids = new Set(objs.map((o) => o.id));
    this.commit('Centré sur le plateau', this.mapObjects(ids, (o) => translateObject(o, [-c[0], -c[1], 0])));
  }

  /** Déplace la sélection d'un vecteur (flèches du clavier). */
  nudgeSelected(delta: Vec3) {
    const ids = new Set(this.state.selection);
    this.commit('Déplacement', this.mapObjects(ids, (o) => translateObject(o, delta)));
  }

  /**
   * Symétrie (miroir) de la sélection selon un axe du monde, par rapport au centre de la sélection.
   * Mathématiquement : D·R·S = (D·R·D)·(D·S) — la rotation reste propre, l'échelle locale change de signe.
   * L'export inverse alors l'ordre des triangles : les normales restent sortantes.
   */
  mirrorSelected(axis: 0 | 1 | 2) {
    const objs = this.selectedObjects.filter((o) => !o.locked);
    if (!objs.length) return;
    const c = bboxCenter(objectsBBox(objs));
    const d: Vec3 = [1, 1, 1];
    d[axis] = -1;
    const D = scaling(d);
    const ids = new Set(objs.map((o) => o.id));
    this.commit(`Symétrie ${'XYZ'[axis]}`, this.mapObjects(ids, (o) => {
      const t = o.transform;
      const R = multiply(D, multiply(rotationEulerDeg(t.rotation), D));
      const p = [...t.position] as Vec3;
      p[axis] = c[axis] - (p[axis] - c[axis]);
      const sc = [...t.scale] as Vec3;
      // D·S : l'axe local qui correspond à l'axe monde après D·R·D… se simplifie en un changement de signe de l'axe « axis ».
      sc[axis] = -sc[axis];
      return { ...o, transform: cleanTransform({ position: p, rotation: eulerDegFromRotation(R), scale: sc }) };
    }));
  }

  /** Aligne les objets sélectionnés (≥ 2) sur le minimum, le centre ou le maximum de la sélection. */
  alignSelected(axis: 0 | 1 | 2, mode: 'min' | 'center' | 'max') {
    const objs = this.selectedObjects.filter((o) => !o.locked);
    if (objs.length < 2) return;
    const g = objectsBBox(objs);
    const target = mode === 'min' ? g.min[axis] : mode === 'max' ? g.max[axis] : (g.min[axis] + g.max[axis]) / 2;
    const ids = new Set(objs.map((o) => o.id));
    const labels = { min: ['à gauche', 'à l\u2019avant', 'en bas'], center: ['au centre (X)', 'au centre (Y)', 'au centre (Z)'], max: ['à droite', 'à l\u2019arrière', 'en haut'] };
    this.commit(`Alignement ${labels[mode][axis]}`, this.mapObjects(ids, (o) => {
      const b = objectWorldBBox(o);
      const cur = mode === 'min' ? b.min[axis] : mode === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2;
      const delta: Vec3 = [0, 0, 0];
      delta[axis] = target - cur;
      return Math.abs(delta[axis]) < 1e-9 ? o : translateObject(o, delta);
    }));
  }

  /**
   * Union / soustraction / intersection des objets sélectionnés (dans l'ordre de sélection : le premier est la base,
   * les suivants sont fusionnés, retranchés ou intersectés). Les objets d'origine sont remplacés par UN objet maillage ;
   * tout est annulable en une étape. Le résultat est vérifié (solide fermé, volume > 0) avant d'être appliqué.
   */
  async booleanSelected(op: BooleanOp, engine: BooleanEngine): Promise<string> {
    const byId = new Map(this.state.doc.objects.map((o) => [o.id, o]));
    const ops = this.state.selection.map((id) => byId.get(id)).filter((o): o is SceneObject => !!o && o.visible && !o.locked);
    if (ops.length < 2) throw new Error('Sélectionne au moins deux objets visibles et déverrouillés.');
    const before = this.state.revision;
    const { mesh } = await runBoolean(engine, op, ops.map(objectWorldMesh));
    if (this.state.revision !== before) throw new Error('Le projet a changé pendant le calcul : recommence l’opération.');
    // Maillage centré sur sa boîte englobante ; la position de l'objet reste celle du résultat dans le monde.
    const bb = meshBBox(mesh);
    const c = bboxCenter(bb);
    const local = translateMesh(mesh, [-c[0], -c[1], -c[2]]);
    const name = `${BOOLEAN_LABELS[op]} de ${ops.length} objets`;
    this.counter++;
    const obj: MeshObject = {
      id: uid(), kind: 'mesh', name, mesh: local, meshKey: uid(),
      source: { fileName: name, triangles: local.indices.length / 3, watertight: true, importedAt: Date.now() },
      transform: { position: [c[0], c[1], c[2]], rotation: [0, 0, 0], scale: [1, 1, 1] },
      color: ops[0].color, visible: true, locked: false,
      // Les objets d'origine sont conservés dans la recette : « Séparer en objets d'origine » les restitue.
      recipe: { type: 'boolean', op, operands: ops },
    };
    const gone = new Set(ops.map((o) => o.id));
    const idx = Math.min(...ops.map((o) => this.state.doc.objects.indexOf(o)));
    const rest = this.state.doc.objects.filter((o) => !gone.has(o.id));
    rest.splice(Math.min(idx, rest.length), 0, obj);
    this.commit(name, { ...this.state.doc, objects: rest }, [obj.id]);
    return obj.id;
  }

  /** Annule la fusion : remplace le résultat booléen par ses objets d'origine (modifiables) — une étape d'historique. */
  ungroupBoolean(id: string): boolean {
    const o = this.state.doc.objects.find((x) => x.id === id);
    if (!o || o.kind !== 'mesh' || o.recipe?.type !== 'boolean') return false;
    const operands = o.recipe.operands;
    const idx = this.state.doc.objects.indexOf(o);
    const rest = this.state.doc.objects.filter((x) => x.id !== id);
    rest.splice(idx, 0, ...operands);
    this.commit('Séparation en objets d’origine', { ...this.state.doc, objects: rest }, operands.map((x) => x.id));
    return true;
  }

  /** Recalcule le résultat avec une autre opération, à partir des objets d'origine conservés. */
  async recomputeBoolean(id: string, op: BooleanOp, engine: BooleanEngine): Promise<void> {
    const o = this.state.doc.objects.find((x) => x.id === id);
    if (!o || o.kind !== 'mesh' || o.recipe?.type !== 'boolean') throw new Error('Cet objet n’est pas un résultat booléen réversible.');
    const operands = o.recipe.operands;
    const before = this.state.revision;
    const { mesh } = await runBoolean(engine, op, operands.map(objectWorldMesh));
    if (this.state.revision !== before) throw new Error('Le projet a changé pendant le calcul : recommence l’opération.');
    const c = bboxCenter(meshBBox(mesh));
    const local = translateMesh(mesh, [-c[0], -c[1], -c[2]]);
    const next: MeshObject = { ...o, mesh: local, meshKey: uid(), name: `${BOOLEAN_LABELS[op]} de ${operands.length} objets`,
      source: { ...o.source, triangles: local.indices.length / 3 }, transform: { position: [c[0], c[1], c[2]], rotation: [0, 0, 0], scale: [1, 1, 1] },
      recipe: { type: 'boolean', op, operands } };
    this.commit(`Recalcul : ${BOOLEAN_LABELS[op]}`, { ...this.state.doc, objects: this.state.doc.objects.map((x) => (x.id === id ? next : x)) }, [id]);
  }

  /** Répartit régulièrement les centres des objets (≥ 3) entre les deux extrêmes, selon un axe. */
  distributeSelected(axis: 0 | 1 | 2) {
    const objs = this.selectedObjects.filter((o) => !o.locked);
    if (objs.length < 3) return;
    const centers = objs.map((o) => ({ o, c: bboxCenter(objectWorldBBox(o))[axis] })).sort((a, b) => a.c - b.c);
    const first = centers[0].c, last = centers[centers.length - 1].c;
    const step = (last - first) / (centers.length - 1);
    const moves = new Map(centers.map((e, i) => [e.o.id, first + i * step - e.c]));
    this.commit(`Répartition ${'XYZ'[axis]}`, this.mapObjects(new Set(moves.keys()), (o) => {
      const delta: Vec3 = [0, 0, 0];
      delta[axis] = moves.get(o.id)!;
      return translateObject(o, delta);
    }));
  }

  /** Ajoute un maillage importé (déjà centré), posé sur le plateau dans un emplacement libre. */
  addMesh(mesh: Mesh, info: { name: string; fileName: string; watertight: boolean }): string {
    this.counter++;
    let obj: SceneObject = {
      id: uid(), kind: 'mesh', name: info.name, mesh, meshKey: uid(),
      source: { fileName: info.fileName, triangles: mesh.indices.length / 3, watertight: info.watertight, importedAt: Date.now() },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      color: PALETTE[7], visible: true, locked: false,
    } satisfies MeshObject;
    obj = placeInFreeSpot(dropObjectToPlate(obj), this.state.doc.objects);
    this.commit(`Import : ${info.name}`, { ...this.state.doc, objects: [...this.state.doc.objects, obj] }, [obj.id]);
    return obj.id;
  }

  /** Ajoute un maillage généré (texte, SVG) avec sa recette ; posé sur le plateau dans un emplacement libre. */
  addGenerated(mesh: Mesh, name: string, recipe: MeshRecipe): string {
    this.counter++;
    let obj: SceneObject = {
      id: uid(), kind: 'mesh', name, mesh, meshKey: uid(), recipe,
      source: { fileName: recipe.type === 'text' ? 'texte' : recipe.type === 'svg' ? 'svg' : 'élément technique', triangles: mesh.indices.length / 3, watertight: true, importedAt: Date.now() },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      color: PALETTE[this.counter % PALETTE.length], visible: true, locked: false,
    } satisfies MeshObject;
    obj = placeInFreeSpot(dropObjectToPlate(obj), this.state.doc.objects);
    this.commit(`Ajout : ${name}`, { ...this.state.doc, objects: [...this.state.doc.objects, obj] }, [obj.id]);
    return obj.id;
  }

  /** Régénère un maillage généré avec de nouveaux réglages : position, rotation, échelle, nom et couleur conservés (annulable). */
  updateGenerated(id: string, mesh: Mesh, recipe: MeshRecipe): boolean {
    const o = this.state.doc.objects.find((x) => x.id === id);
    if (!o || o.kind !== 'mesh' || o.locked) return false;
    const next: MeshObject = { ...o, mesh, meshKey: uid(), recipe, source: { ...o.source, triangles: mesh.indices.length / 3, watertight: true } };
    this.commit(recipe.type === 'text' ? 'Texte modifié' : recipe.type === 'svg' ? 'Extrusion modifiée' : 'Élément technique modifié', { ...this.state.doc, objects: this.state.doc.objects.map((x) => (x.id === id ? next : x)) }, [id]);
    return true;
  }

  /** Remplace entièrement le document (chargement) et vide l'historique. */
  load(doc: ProjectDoc) {
    this.undoStack = [];
    this.redoStack = [];
    this.counter = doc.objects.length;
    this.state = this.makeState(doc, [], this.state.tool, 0, false);
    this.listeners.forEach((l) => l());
  }

  /** Construit un document modifié pour l'aperçu pendant un glisser. */
  withTransforms(base: ProjectDoc, updates: Map<string, Transform>): ProjectDoc {
    return { ...base, objects: base.objects.map((o) => (updates.has(o.id) ? { ...o, transform: cleanTransform(updates.get(o.id)!) } : o)) };
  }
}

export function translateObject(o: SceneObject, d: Vec3): SceneObject {
  const p = o.transform.position;
  return { ...o, transform: { ...o.transform, position: [round(p[0] + d[0], 4), round(p[1] + d[1], 4), round(p[2] + d[2], 4)] } };
}

export function dropObjectToPlate(o: SceneObject): SceneObject {
  const bb = objectWorldBBox(o);
  if (isEmptyBBox(bb) || Math.abs(bb.min[2]) < 1e-6) return o;
  return translateObject(o, [0, 0, -bb.min[2]]);
}

function cleanTransform(t: Transform): Transform {
  const r = (v: Vec3, d: number): Vec3 => [round(v[0], d), round(v[1], d), round(v[2], d)];
  const s = t.scale.map((v) => (Math.abs(v) < 1e-4 ? (v < 0 ? -1e-4 : 1e-4) : v)) as Vec3;
  return { position: r(t.position, 4), rotation: r(t.rotation, 4), scale: r(s, 5) };
}

function copyName(name: string): string {
  const m = /^(.*) \(copie(?: (\d+))?\)$/.exec(name);
  if (!m) return `${name} (copie)`;
  return `${m[1]} (copie ${m[2] ? Number(m[2]) + 1 : 2})`;
}

/** Cherche un emplacement libre (sans chevauchement en vue de dessus) proche du centre. */
function placeInFreeSpot(o: SceneObject, others: SceneObject[]): SceneObject {
  const visible = others.filter((x) => x.visible);
  if (!visible.length) return o;
  const boxes = visible.map(objectWorldBBox);
  const own = objectWorldBBox(o);
  const gap = 5;
  const overlaps = (dx: number, dy: number) => boxes.some((b) =>
    own.min[0] + dx < b.max[0] + gap && own.max[0] + dx > b.min[0] - gap &&
    own.min[1] + dy < b.max[1] + gap && own.max[1] + dy > b.min[1] - gap);
  const step = 10;
  for (let ring = 0; ring <= 12; ring++) {
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        if (!overlaps(i * step, j * step)) return translateObject(o, [i * step, j * step, 0]);
      }
    }
  }
  return o;
}
