/**
 * Tutoriels interactifs (phase 3). Chaque étape décrit une manipulation à faire DANS le vrai éditeur ;
 * la validation est automatique : `check` compare l'état de l'éditeur à celui du début de l'étape.
 * Le moteur (TutorialRunner) est pur : il est testé sans navigateur en pilotant un EditorStore.
 */
import type { EditorState } from '../core/editor/store';
import type { SceneObject } from '../core/project/model';
import { isPrimitive } from '../core/project/model';

export interface TutorialContext {
  /** État actuel de l'éditeur. */
  state: EditorState;
  /** État au moment où l'étape a commencé. */
  start: EditorState;
  /** Événements de l'interface survenus depuis le début de l'étape : 'saved', 'exported', 'imported', 'check-tab', 'checked'. */
  events: ReadonlySet<string>;
}

export interface TutorialStep {
  id: string;
  title: string;
  instruction: string;
  /** Sélecteur CSS de l'élément à mettre en évidence (`[data-testid=…]`). */
  target?: string;
  /** Indice affiché sur demande, ou automatiquement après un moment sans progrès. */
  hint: string;
  check: (ctx: TutorialContext) => boolean;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  level: 'debutant' | 'intermediaire';
  minutes: number;
  /** Nécessite les opérations booléennes : indisponible tant qu'elles ne fonctionnent pas. */
  requires?: 'boolean';
  steps: TutorialStep[];
}

// ───────── Aides de validation ─────────
const prims = (s: EditorState) => s.doc.objects.filter(isPrimitive);
const count = (s: EditorState) => s.doc.objects.length;
const near = (a: number, b: number, t = 0.01) => Math.abs(a - b) <= t;
const added = (shape: string) => ({ state, start }: TutorialContext) =>
  count(state) > count(start) && prims(state).filter((o) => o.shape === shape).length > prims(start).filter((o) => o.shape === shape).length;
const sig = (o: SceneObject) => JSON.stringify(o.transform);
const changed = (state: EditorState, start: EditorState, pick: (o: SceneObject) => string) => {
  const before = new Map(start.doc.objects.map((o) => [o.id, pick(o)]));
  return state.doc.objects.some((o) => before.has(o.id) && before.get(o.id) !== pick(o));
};
const lastLabel = (s: EditorState) => s.past[s.past.length - 1]?.label ?? '';

export const TUTORIALS: Tutorial[] = [
  {
    id: 'premiere-forme', title: 'Ma première forme', level: 'debutant', minutes: 5,
    summary: 'Ajouter un cube, le déplacer, changer sa taille, annuler, rétablir et enregistrer.',
    steps: [
      { id: 'ajouter', title: 'Ajouter un cube', target: '[data-testid=add-cube]',
        instruction: 'Dans la bibliothèque de formes (à gauche), clique sur « Cube ». Il apparaît sur le plateau.',
        hint: 'Le panneau « Formes » est à gauche. Sur téléphone, ouvre-le avec le bouton « Formes » en bas de la vue.',
        check: added('cube') },
      { id: 'deplacer', title: 'Déplacer le cube', target: '[data-testid=pos-x]',
        instruction: 'Change la position X du cube : tape une valeur (par exemple 30) dans le champ « X » de la section Position, puis valide avec Entrée. Tu peux aussi faire glisser la flèche rouge dans la vue 3D.',
        hint: 'Si tu ne vois pas le champ, clique sur le cube pour le sélectionner : ses propriétés s’affichent à droite.',
        check: ({ state, start }) => changed(state, start, sig) },
      { id: 'taille', title: 'Changer sa taille', target: '[data-testid=properties]',
        instruction: 'Dans les propriétés du cube, modifie une dimension (par exemple la taille : 30 mm) puis valide avec Entrée.',
        hint: 'Les dimensions sont tout en haut des propriétés. Les valeurs sont en millimètres.',
        check: ({ state, start }) => changed(state, start, (o) => (isPrimitive(o) ? JSON.stringify(o.params) : '')) },
      { id: 'annuler', title: 'Annuler', target: '[data-testid=undo]',
        instruction: 'Rien n’est définitif : clique sur « Annuler » (ou Ctrl + Z) pour revenir en arrière d’une étape.',
        hint: 'Le bouton Annuler (flèche vers la gauche, en haut) n’est actif que s’il y a quelque chose à annuler : fais d’abord une modification (déplace ou redimensionne le cube).',
        check: ({ state, start }) => state.future.length > start.future.length },
      { id: 'retablir', title: 'Rétablir', target: '[data-testid=redo]',
        instruction: 'Clique maintenant sur « Rétablir » (ou Ctrl + Y) pour refaire ce que tu viens d’annuler.',
        hint: 'Rétablir est juste à droite d’Annuler. Il n’est actif qu’après une annulation.',
        check: ({ state, start }) => state.past.length > start.past.length },
      { id: 'enregistrer', title: 'Enregistrer', target: '[data-testid=save]',
        instruction: 'Clique sur « Enregistrer » (ou Ctrl + S). Ton projet est aussi sauvegardé automatiquement, dans ton navigateur.',
        hint: 'Le bouton Enregistrer est en haut à droite. Le statut du projet s’affiche à côté de son nom.',
        check: ({ events }) => events.has('saved') },
    ],
  },
  {
    id: 'verifier-impression', title: 'Vérifier avant d’imprimer', level: 'debutant', minutes: 4,
    summary: 'Ajouter une forme, lancer la vérification avant impression et comprendre le résultat (constat certain ou estimation).',
    steps: [
      { id: 'ajouter', title: 'Ajouter une forme', target: '[data-testid=add-cube]',
        instruction: 'Clique sur « Cube » pour avoir quelque chose à vérifier.',
        hint: 'La bibliothèque de formes est à gauche.', check: added('cube') },
      { id: 'onglet', title: 'Ouvrir l’onglet Vérifier', target: '[data-testid=tab-check]',
        instruction: 'Dans le panneau de droite, ouvre l’onglet « Vérifier ».',
        hint: 'Sur téléphone, ouvre d’abord le panneau Propriétés.', check: ({ events }) => events.has('check-tab') },
      { id: 'lancer', title: 'Lancer la vérification', target: '[data-testid=run-check]',
        instruction: 'Clique sur « Lancer la vérification ». Lis le résumé : « constat certain » = mesuré ; « estimation » = à confirmer dans ton slicer. Une liste vide ne garantit jamais que l’objet soit imprimable.',
        hint: 'Le bouton est tout en haut de l’onglet.', check: ({ events }) => events.has('checked') },
    ],
  },
  {
    id: 'texte-relief', title: 'Écrire un texte en relief', level: 'debutant', minutes: 4,
    summary: 'Créer un texte en 3D, le poser sur une plaque et le vérifier avant impression.',
    steps: [
      { id: 'texte', title: 'Créer le texte', target: '[data-testid=add-text]',
        instruction: 'Clique sur « Texte en relief », écris un mot, puis « Ajouter le texte ». Les dimensions finales s’affichent avant de valider.',
        hint: 'Le bouton est en haut du panneau de gauche.', check: ({ state }) => state.doc.objects.some((o) => o.kind === 'mesh' && o.recipe?.type === 'text') },
      { id: 'plaque', title: 'Ajouter une plaque dessous', target: '[data-testid=add-box]',
        instruction: 'Ajoute un pavé droit : il servira de plaque. Redimensionne-le pour qu’il dépasse un peu du texte, et pose-le dessous (le texte doit toucher la plaque, pas flotter).',
        hint: 'Le texte et la plaque sont des objets séparés : ils ne sont pas fusionnés, mais une pièce posée sur l’autre tient à l’impression.', check: added('box') },
      { id: 'verif', title: 'Vérifier', target: '[data-testid=run-check]',
        instruction: 'Ouvre l’onglet « Vérifier » et lance la vérification : le texte flottant ou trop fin serait signalé.',
        hint: 'Onglet « Vérifier » dans le panneau de droite.', check: ({ events }) => events.has('checked') },
    ],
  },
  {
    id: 'plaque-cylindre', title: 'Plaque et cylindre (scénario de validation)', level: 'debutant', minutes: 8,
    summary: 'Une plaque de 60 × 25 × 4 mm et un cylindre de 5 mm de diamètre qui la traverse, puis l’export STL.',
    steps: [
      { id: 'pave', title: 'Ajouter un pavé droit', target: '[data-testid=add-box]',
        instruction: 'Clique sur « Pavé droit » dans la bibliothèque de formes.',
        hint: 'Le pavé droit est dans « Formes de base », à côté du cube.', check: added('box') },
      { id: 'dimensions', title: 'Régler 60 × 25 × 4 mm', target: '[data-testid=param-length]',
        instruction: 'Règle la longueur à 60, la largeur à 25 et la hauteur à 4 (en mm). Valide chaque valeur avec Entrée.',
        hint: 'Longueur = selon X, largeur = selon Y, hauteur = selon Z. Vérifie les cotes affichées dans la vue.',
        check: ({ state }) => prims(state).some((o) => o.shape === 'box' && near(o.params.length, 60) && near(o.params.width, 25) && near(o.params.height, 4)) },
      { id: 'cylindre', title: 'Ajouter un cylindre', target: '[data-testid=add-cylinder]',
        instruction: 'Ajoute maintenant un « Cylindre ».',
        hint: 'Le cylindre est dans « Formes de base ».', check: added('cylinder') },
      { id: 'diametre', title: 'Diamètre de 5 mm', target: '[data-testid=param-diameter]',
        instruction: 'Règle le diamètre du cylindre à 5 mm. Garde sa hauteur de 20 mm : il dépassera de chaque côté de la plaque.',
        hint: 'Sélectionne le cylindre (clic dessus ou dans l’onglet Objets) pour voir ses propriétés.',
        check: ({ state }) => prims(state).some((o) => o.shape === 'cylinder' && near(o.params.diameter, 5)) },
      { id: 'traverser', title: 'Faire traverser la plaque', target: '[data-testid=pos-z]',
        instruction: 'Place le cylindre au même X et Y que la plaque, et à la même hauteur Z (2 mm si la plaque est posée sur le plateau) : le cylindre traverse la plaque de part en part.',
        hint: 'Compare avec la position de la plaque (clique dessus). Astuce : sélectionne les deux objets et utilise « Aligner » → « Centre » sur X, Y et Z.',
        check: ({ state }) => {
          const p = prims(state).find((o) => o.shape === 'box' && near(o.params.length, 60));
          const c = prims(state).find((o) => o.shape === 'cylinder' && near(o.params.diameter, 5));
          return !!p && !!c && near(c.transform.position[0], p.transform.position[0]) && near(c.transform.position[1], p.transform.position[1]) && near(c.transform.position[2], p.transform.position[2]);
        } },
      { id: 'exporter', title: 'Exporter en STL', target: '[data-testid=export-open]',
        instruction: 'Clique sur « Exporter », choisis « Tout le projet » puis « Exporter ». Le fichier part vers ton slicer. (Pour percer un vrai trou, voir le tutoriel « Percer un trou ».)',
        hint: 'Le bouton bleu « Exporter » est en haut à droite. Choisis le format binaire, plus compact.',
        check: ({ events }) => events.has('exported') },
    ],
  },
  {
    id: 'symetrie-alignement', title: 'Symétrie et alignement', level: 'debutant', minutes: 6,
    summary: 'Retourner une flèche comme dans un miroir, puis aligner deux objets.',
    steps: [
      { id: 'fleche', title: 'Ajouter une flèche', target: '[data-testid=add-arrow]',
        instruction: 'Dans « Formes décoratives », clique sur « Flèche ».',
        hint: 'Si les formes décoratives sont masquées, vérifie ton niveau d’utilisation dans l’en-tête du panneau Formes.', check: added('arrow') },
      { id: 'miroir', title: 'Retourner la flèche', target: '[data-testid=mirror-x]',
        instruction: 'Dans les propriétés, section « Symétrie (miroir) », clique sur « Selon X » : la flèche se retourne.',
        hint: 'Sélectionne d’abord la flèche. La section Symétrie est dans le panneau Propriétés à droite.',
        check: ({ state }) => state.doc.objects.some((o) => o.transform.scale[0] * o.transform.scale[1] * o.transform.scale[2] < 0) },
      { id: 'deuxieme', title: 'Ajouter un cube', target: '[data-testid=add-cube]',
        instruction: 'Ajoute un cube : il se place à côté de la flèche.',
        hint: 'Le cube est dans « Formes de base ».', check: added('cube') },
      { id: 'selection', title: 'Sélectionner les deux objets', target: '[data-testid=object-list]',
        instruction: 'Sélectionne la flèche ET le cube : clique sur l’un puis Maj + clic sur l’autre, ou appuie sur Ctrl + A.',
        hint: 'Ctrl + A sélectionne tout le plateau d’un coup. Les objets sélectionnés sont entourés de bleu.',
        check: ({ state }) => state.selection.length >= 2 },
      { id: 'aligner', title: 'Aligner', target: '[data-testid=align-y-center]',
        instruction: 'Dans « Aligner la sélection », clique sur « Centre » sur la ligne Y : les deux objets se retrouvent centrés l’un par rapport à l’autre.',
        hint: 'La grille d’alignement a une ligne par axe (X, Y, Z) et trois colonnes : début, centre, fin.',
        check: ({ state }) => lastLabel(state).startsWith('Alignement') },
    ],
  },
  {
    id: 'percer-trou', title: 'Percer un trou (soustraction)', level: 'intermediaire', minutes: 8, requires: 'boolean',
    summary: 'Percer une plaque avec un cylindre grâce à la soustraction, puis exporter le solide obtenu.',
    steps: [
      { id: 'pave', title: 'Ajouter une plaque', target: '[data-testid=add-box]',
        instruction: 'Ajoute un « Pavé droit » et règle-le à 60 × 25 × 4 mm.',
        hint: 'Les dimensions sont dans les propriétés, à droite.',
        check: ({ state }) => prims(state).some((o) => o.shape === 'box' && near(o.params.length, 60) && near(o.params.width, 25) && near(o.params.height, 4)) },
      { id: 'cylindre', title: 'Ajouter le cylindre de perçage', target: '[data-testid=add-cylinder]',
        instruction: 'Ajoute un « Cylindre » de 5 mm de diamètre, centré sur la plaque et qui la dépasse de chaque côté.',
        hint: 'Le cylindre doit traverser entièrement la plaque : sa hauteur doit dépasser 4 mm.',
        check: ({ state }) => prims(state).some((o) => o.shape === 'cylinder' && near(o.params.diameter, 5) && o.params.height > 4) },
      { id: 'selection', title: 'Sélectionner dans le bon ordre', target: '[data-testid=object-list]',
        instruction: 'Clique d’abord sur la plaque (l’objet à garder), puis Maj + clic sur le cylindre (celui qui creuse).',
        hint: 'Le premier objet sélectionné est la base de la soustraction.',
        check: ({ state }) => {
          const first = state.doc.objects.find((o) => o.id === state.selection[0]);
          return state.selection.length === 2 && !!first && isPrimitive(first) && first.shape === 'box';
        } },
      { id: 'soustraire', title: 'Soustraire', target: '[data-testid=bool-subtract]',
        instruction: 'Dans « Combiner les objets », clique sur « Soustraire ». Le cylindre disparaît en laissant son trou.',
        hint: 'Si le bouton est grisé, sélectionne bien deux objets visibles et déverrouillés.',
        check: ({ state }) => state.doc.objects.length === 1 && state.doc.objects[0].kind === 'mesh' && lastLabel(state).startsWith('Soustraction') },
      { id: 'exporter', title: 'Exporter le solide percé', target: '[data-testid=export-open]',
        instruction: 'Exporte le résultat en STL : c’est un solide fermé, vérifié par l’application.',
        hint: 'Bouton « Exporter » en haut à droite.', check: ({ events }) => events.has('exported') },
    ],
  },
];

export const TUTORIAL_MAP: Record<string, Tutorial> = Object.fromEntries(TUTORIALS.map((t) => [t.id, t]));

export type TutorialAvailability = { available: true } | { available: false; reason: string };

/** Un tutoriel qui exige les booléens reste indisponible tant que le moteur n'est pas réellement chargé. */
export function tutorialAvailability(t: Tutorial, booleans: { state: 'loading' | 'ready' | 'unavailable'; reason?: string }): TutorialAvailability {
  if (t.requires === 'boolean' && booleans.state !== 'ready') {
    return { available: false, reason: booleans.state === 'loading'
      ? 'Vérification du moteur de calcul des opérations booléennes…'
      : 'Indisponible : ce tutoriel nécessite les opérations booléennes, qui ne sont pas actives dans cette version de l’application.' };
  }
  return { available: true };
}

export interface TutorialView {
  stepIndex: number;
  total: number;
  done: boolean;
  /** Indice de l'étape en cours révélé ? */
  hintShown: boolean;
  /** Dernière étape franchie (pour un message d'encouragement). */
  justCompleted: string | null;
}

/** Suit la progression : valide automatiquement chaque étape et avance. Aucune dépendance à l'interface. */
export class TutorialRunner {
  private index: number;
  private start: EditorState;
  private events = new Set<string>();
  private listeners = new Set<() => void>();
  private view: TutorialView;
  /** Appelée à chaque changement d'étape (pour sauvegarder la progression). */
  onProgress: (step: number, done: boolean) => void = () => {};

  constructor(readonly tutorial: Tutorial, initial: EditorState, startStep = 0) {
    this.index = Math.min(Math.max(0, startStep), tutorial.steps.length);
    this.start = initial;
    this.view = this.makeView(null);
  }

  private makeView(justCompleted: string | null, hintShown = false): TutorialView {
    return { stepIndex: this.index, total: this.tutorial.steps.length, done: this.index >= this.tutorial.steps.length, hintShown, justCompleted };
  }
  private set(v: TutorialView) { this.view = v; this.listeners.forEach((l) => l()); }

  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getView = () => this.view;
  get step(): TutorialStep | null { return this.tutorial.steps[this.index] ?? null; }

  /** À appeler à chaque changement de l'éditeur. Renvoie true si l'étape a été validée. */
  update(state: EditorState): boolean {
    const step = this.step;
    if (!step) return false;
    if (!step.check({ state, start: this.start, events: this.events })) return false;
    this.advance(state, step.title);
    return true;
  }

  /** Événement d'interface ('saved', 'exported', 'imported', 'check-tab', 'checked') puis validation éventuelle. */
  emit(name: string, state: EditorState): boolean {
    this.events.add(name);
    return this.update(state);
  }

  showHint() { if (this.step && !this.view.hintShown) this.set({ ...this.view, hintShown: true }); }

  /** Passer une étape sans la réussir (aide, jamais bloquant). */
  skip(state: EditorState) { if (this.step) this.advance(state, null); }

  private advance(state: EditorState, completed: string | null) {
    this.index++;
    this.start = state;
    this.events = new Set();
    this.onProgress(this.index, this.index >= this.tutorial.steps.length);
    this.set(this.makeView(completed));
  }
}
