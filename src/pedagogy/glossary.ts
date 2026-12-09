/** Glossaire pédagogique (phase 3). Données pures : testées sans navigateur. */
export type GlossaryCategory = 'modelisation' | 'impression' | 'fichiers';

export interface GlossaryEntry {
  id: string;
  term: string;
  category: GlossaryCategory;
  /** Définition courte, en langage simple. */
  definition: string;
  /** Exemple concret ou conseil, facultatif. */
  example?: string;
  /** Identifiants d'autres entrées liées. */
  see?: string[];
  /** Fiche d'aide d'outil associée dans l'éditeur, s'il y en a une. */
  tool?: string;
}

export const CATEGORY_LABELS: Record<GlossaryCategory, string> = {
  modelisation: 'Modélisation',
  impression: 'Impression 3D',
  fichiers: 'Fichiers et formats',
};

export const GLOSSARY: GlossaryEntry[] = [
  // ---- Modélisation ----
  { id: 'axe', term: 'Axe (X, Y, Z)', category: 'modelisation', definition: 'Les trois directions de l’espace. Dans FormaLab : X va de gauche à droite (rouge), Y d’avant en arrière (vert), Z de bas en haut (bleu).', example: 'Une plaque de 60 × 25 × 4 mm mesure 60 mm selon X, 25 selon Y et 4 en hauteur (Z).', see: ['origine', 'plateau'] },
  { id: 'origine', term: 'Origine', category: 'modelisation', definition: 'Le point (0, 0, 0), au centre du plateau, au niveau de sa surface. Toutes les positions sont mesurées à partir de lui.', see: ['axe'] },
  { id: 'primitive', term: 'Forme de base (primitive)', category: 'modelisation', definition: 'Une forme simple prête à l’emploi : cube, cylindre, sphère, cône… On assemble des formes de base pour construire un objet.', example: 'Un porte-clés = un pavé arrondi + un cylindre pour l’anneau.', tool: 'addShape' },
  { id: 'parametre', term: 'Paramètre', category: 'modelisation', definition: 'Une valeur qui définit une forme : longueur, diamètre, nombre de côtés… La modifier recalcule la forme sans la déformer.', example: 'Changer le diamètre d’un cylindre de 20 à 5 mm.', see: ['parametrique'], tool: 'dimensions' },
  { id: 'parametrique', term: 'Modèle paramétrique', category: 'modelisation', definition: 'Un modèle décrit par des paramètres modifiables à tout moment, plutôt que par des triangles figés.', see: ['parametre', 'maillage'] },
  { id: 'translation', term: 'Déplacement (translation)', category: 'modelisation', definition: 'Changer la position d’un objet sans le tourner ni changer sa taille.', tool: 'move' },
  { id: 'rotation', term: 'Rotation', category: 'modelisation', definition: 'Faire tourner un objet autour d’un axe, en degrés. 90° = un quart de tour.', tool: 'rotate' },
  { id: 'echelle', term: 'Échelle', category: 'modelisation', definition: 'Multiplier la taille d’un objet. 2 = deux fois plus grand, 0,5 = deux fois plus petit. Une échelle différente par axe déforme l’objet.', example: 'Une sphère étirée selon X devient un ovale (ellipsoïde).', tool: 'scale' },
  { id: 'symetrie', term: 'Symétrie (miroir)', category: 'modelisation', definition: 'Retourner un objet comme dans un miroir. Utile pour obtenir la pièce gauche à partir de la pièce droite.', tool: 'mirror' },
  { id: 'alignement', term: 'Alignement', category: 'modelisation', definition: 'Placer plusieurs objets sur un même bord ou un même centre.', tool: 'align' },
  { id: 'magnetisme', term: 'Magnétisme (aimant)', category: 'modelisation', definition: 'Les déplacements sautent de pas réguliers (par exemple 1 mm) pour obtenir facilement des valeurs rondes. Maintiens Alt pour le désactiver ponctuellement.', tool: 'snap' },
  { id: 'boite-englobante', term: 'Boîte englobante', category: 'modelisation', definition: 'La plus petite boîte alignée sur les axes qui contient entièrement un objet. Les cotes affichées en sont les dimensions.', see: ['cote'] },
  { id: 'paroi-mince', term: 'Paroi mince', category: 'impression', definition: 'Une paroi plus fine que ce que la buse peut tracer (en pratique moins de 2 fois son diamètre). Elle peut être ignorée par le slicer, fragile ou trouée.', example: 'Avec une buse de 0,4 mm, évite les parois sous 0,8 mm.' },
  { id: 'objet-flottant', term: 'Objet flottant', category: 'impression', definition: 'Une pièce qui ne touche ni le plateau ni une autre pièce : à l’impression, elle serait déposée dans le vide.', example: 'Une sphère placée à 10 mm au-dessus du plateau, sans rien dessous.', see: ['plateau', 'surplomb'] },
  { id: 'surface-contact', term: 'Surface de contact', category: 'impression', definition: 'L’aire de l’objet qui touche le plateau. Trop petite, la pièce se décolle facilement pendant l’impression.', example: 'Une pyramide posée sur sa pointe adhère très mal.' },
  { id: 'maillage-ferme', term: 'Maillage fermé (étanche)', category: 'fichiers', definition: 'Surface sans trou où chaque arête est partagée par exactement deux triangles. Le slicer sait alors ce qui est dedans et dehors.', example: 'Un cube est fermé ; un cube sans face du dessus ne l’est pas.' },
  { id: 'extrusion', term: 'Extrusion', category: 'modelisation', definition: 'Donner de l’épaisseur à une forme plate en la « tirant » vers le haut. Un dessin 2D devient une pièce 3D.', example: 'Un logo dessiné à plat, extrudé de 3 mm, donne une plaquette.', see: ['svg'] },
  { id: 'svg', term: 'SVG (dessin vectoriel)', category: 'fichiers', definition: 'Un fichier de dessin fait de lignes et de courbes (et non de pixels). FormaLab peut extruder ses formes remplies.', example: 'Un logo exporté depuis Inkscape en .svg.', see: ['extrusion'] },
  { id: 'relief', term: 'Texte en relief', category: 'modelisation', definition: 'Des lettres qui dépassent du plateau ou d’une plaque, par opposition au texte gravé (en creux).', example: 'Un prénom de 2 mm d’épaisseur posé sur une plaque.' },
  { id: 'obj-3mf', term: 'OBJ et 3MF', category: 'fichiers', definition: 'Deux autres formats de modèles 3D. Le 3MF peut contenir plusieurs objets et est lu par la plupart des slicers récents ; l’OBJ est un format texte très répandu. Le STL reste le plus sûr pour imprimer.', example: 'Exporter en 3MF pour garder les objets séparés dans le slicer.', see: ['stl'] },
  { id: 'cote', term: 'Cote', category: 'modelisation', definition: 'Une dimension affichée sur le modèle, en millimètres.', tool: 'dimensions' },
  { id: 'booleen', term: 'Opération booléenne', category: 'modelisation', definition: 'Combiner deux volumes : union (les fusionner), soustraction (creuser l’un dans l’autre), intersection (garder la partie commune).', example: 'Soustraire un cylindre d’une plaque pour percer un trou.' },
  { id: 'maillage', term: 'Maillage', category: 'modelisation', definition: 'La surface d’un objet découpée en petits triangles. C’est ce que contient un fichier STL et ce que lit le slicer.', see: ['triangle', 'stl', 'etanche'] },
  { id: 'triangle', term: 'Triangle (facette)', category: 'modelisation', definition: 'L’élément de base d’un maillage. Plus il y a de triangles, plus les courbes sont lisses, mais plus le fichier est lourd.', see: ['segments'] },
  { id: 'segments', term: 'Segments (finesse)', category: 'modelisation', definition: 'Nombre de côtés utilisés pour approcher un cercle. 64 segments donnent un cylindre bien rond à l’impression.' },
  { id: 'normale', term: 'Normale', category: 'modelisation', definition: 'La direction vers laquelle une face « regarde ». Toutes les normales d’un solide doivent pointer vers l’extérieur, sinon le slicer peut se tromper.', see: ['maillage'] },
  { id: 'etanche', term: 'Maillage fermé (étanche)', category: 'modelisation', definition: 'Un maillage sans trou ni bord libre : il délimite un vrai volume. C’est indispensable pour une impression fiable.', see: ['manifold'] },
  { id: 'manifold', term: 'Manifold (2-variété)', category: 'modelisation', definition: 'Chaque arête est partagée par exactement deux faces. Un maillage « non manifold » a des arêtes partagées par trois faces ou plus, ce qui le rend ambigu.', see: ['etanche'] },
  { id: 'chanfrein', term: 'Chanfrein', category: 'modelisation', definition: 'Une arête coupée en biais, à plat. Il réduit les angles vifs et aide à l’impression des bords inférieurs.', see: ['conge'] },
  { id: 'conge', term: 'Congé (arrondi)', category: 'modelisation', definition: 'Une arête arrondie. Le pavé arrondi en a sur ses arêtes verticales.', see: ['chanfrein'] },
  { id: 'tolerance', term: 'Tolérance (jeu)', category: 'modelisation', definition: 'Petit espace volontaire entre deux pièces qui doivent s’emboîter. Pour une imprimante FDM, compte souvent 0,2 à 0,4 mm.', example: 'Un axe de 5 mm passe dans un trou de 5,3 mm.' },

  // ---- Impression ----
  { id: 'plateau', term: 'Plateau', category: 'impression', definition: 'La surface sur laquelle l’imprimante dépose la première couche. Dans FormaLab, il correspond à Z = 0. Un objet doit y être posé.', tool: 'drop' },
  { id: 'volume-impression', term: 'Volume d’impression', category: 'impression', definition: 'Les dimensions maximales imprimables. Elegoo Neptune 4 Pro : 225 × 225 × 265 mm. Il est dessiné en fil de fer dans la vue 3D.' },
  { id: 'slicer', term: 'Slicer (trancheur)', category: 'impression', definition: 'Le logiciel qui découpe le modèle en couches et produit les instructions (G-code) pour l’imprimante : OrcaSlicer, Cura, PrusaSlicer, Elegoo Cura…', see: ['gcode', 'stl'] },
  { id: 'gcode', term: 'G-code', category: 'impression', definition: 'Le fichier d’instructions que l’imprimante exécute (déplacements, températures). Il est produit par le slicer, pas par FormaLab.', see: ['slicer'] },
  { id: 'fdm', term: 'FDM', category: 'impression', definition: 'Dépôt de fil fondu : la technique des imprimantes comme la Neptune 4 Pro. Un fil de plastique est fondu et déposé couche par couche.' },
  { id: 'couche', term: 'Hauteur de couche', category: 'impression', definition: 'L’épaisseur de chaque couche imprimée, souvent 0,2 mm. Plus elle est fine, plus c’est précis… et long.' },
  { id: 'buse', term: 'Buse', category: 'impression', definition: 'L’embout chauffé par lequel sort le plastique. Diamètre courant : 0,4 mm. Une paroi plus fine que la buse s’imprime mal.', see: ['paroi'] },
  { id: 'paroi', term: 'Épaisseur de paroi', category: 'impression', definition: 'L’épaisseur d’un mur du modèle. Vise au moins 0,8 mm (deux passages de buse de 0,4 mm) pour une pièce solide.' },
  { id: 'surplomb', term: 'Surplomb', category: 'impression', definition: 'Une partie qui dépasse dans le vide au-dessus de la couche précédente. Au-delà d’environ 45°, il faut souvent des supports.', see: ['support'] },
  { id: 'support', term: 'Support', category: 'impression', definition: 'Une structure temporaire ajoutée par le slicer sous les surplombs, retirée après impression.', see: ['surplomb'] },
  { id: 'remplissage', term: 'Remplissage', category: 'impression', definition: 'La structure intérieure (en grille, nid d’abeille…) d’une pièce imprimée. 15 à 20 % suffit souvent. Il se règle dans le slicer.' },
  { id: 'pont', term: 'Pont', category: 'impression', definition: 'Une portion imprimée dans le vide entre deux appuis. Les ponts courts s’impriment sans support.' },
  { id: 'adhesion', term: 'Adhérence (bordure, radeau)', category: 'impression', definition: 'Ce qui maintient la pièce collée au plateau. Une grande face à plat sur le plateau aide beaucoup.' },
  { id: 'pla', term: 'PLA', category: 'impression', definition: 'Le plastique le plus simple à imprimer, idéal pour débuter.' },

  // ---- Fichiers ----
  { id: 'stl', term: 'STL', category: 'fichiers', definition: 'Le format le plus répandu pour l’impression 3D : une liste de triangles, sans couleur ni unité. FormaLab l’écrit en millimètres.', see: ['maillage', 'slicer'], tool: 'export' },
  { id: 'stl-binaire', term: 'STL binaire / ASCII', category: 'fichiers', definition: 'Deux variantes du STL. Le binaire est compact (recommandé) ; l’ASCII est du texte lisible, plus lourd.', see: ['stl'] },
  { id: 'obj', term: 'OBJ', category: 'fichiers', definition: 'Un format de maillage courant en 3D, qui peut contenir plusieurs objets. Prévu en phase 5.' },
  { id: '3mf', term: '3MF', category: 'fichiers', definition: 'Un format moderne qui peut contenir plusieurs objets, des couleurs et des réglages. Prévu en phase 5.' },
  { id: 'projet', term: 'Fichier de projet (.formalab.json)', category: 'fichiers', definition: 'Ton projet FormaLab complet, avec les paramètres modifiables. À garder comme sauvegarde ou pour le transférer sur un autre appareil.', tool: 'save' },
  { id: 'pwa', term: 'PWA (application web installable)', category: 'fichiers', definition: 'Un site qui s’installe comme une application et fonctionne hors connexion. Tes projets restent dans ton navigateur.' },
];

/** Minuscule, sans accents ni ponctuation superflue : « Échelle » et « echelle » se retrouvent. */
export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Recherche : tous les mots doivent apparaître ; les entrées dont le terme correspond passent en premier. */
export function searchGlossary(query: string, category: GlossaryCategory | 'all' = 'all', entries = GLOSSARY): GlossaryEntry[] {
  const words = normalizeText(query).split(' ').filter(Boolean);
  const pool = entries.filter((e) => category === 'all' || e.category === category);
  const scored = pool.flatMap((e) => {
    const term = normalizeText(e.term);
    const all = term + ' ' + normalizeText(e.definition + ' ' + (e.example ?? ''));
    if (!words.every((w) => all.includes(w))) return [];
    const score = words.length === 0 ? 0 : words.every((w) => term.includes(w)) ? (term.startsWith(words[0]) ? 0 : 1) : 2;
    return [{ e, score }];
  });
  return scored.sort((a, b) => a.score - b.score || a.e.term.localeCompare(b.e.term, 'fr')).map((x) => x.e);
}

export const GLOSSARY_MAP: Record<string, GlossaryEntry> = Object.fromEntries(GLOSSARY.map((e) => [e.id, e]));
