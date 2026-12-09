/**
 * Contenu pédagogique des outils disponibles. Chaque fiche répond aux questions
 * du cahier des charges : à quoi sert l'outil, quand, comment, résultat attendu,
 * erreurs fréquentes, conséquences sur l'impression.
 * N'ajouter une fiche que pour un outil réellement fonctionnel.
 */
export interface ToolHelp {
  title: string;
  what: string;
  when: string;
  how: string;
  result: string;
  mistakes?: string;
  printing?: string;
  shortcut?: string;
}

export const TOOL_HELP: Record<string, ToolHelp> = {
  welcome: {
    title: 'Bienvenue dans l’éditeur',
    what: 'Tu travailles sur un plateau virtuel qui a la taille de ton imprimante. Chaque carré de la grille mesure 10 mm.',
    when: 'Commence toujours par ajouter une forme depuis la bibliothèque à gauche.',
    how: 'Clique sur une forme pour l’ajouter. Clique ensuite dessus pour la sélectionner, puis règle ses dimensions à droite.',
    result: 'La forme apparaît posée sur le plateau, prête à être imprimée.',
    mistakes: 'Pour tourner la vue, glisse sur le fond (pas sur un objet). Pour déplacer la vue : clic droit ou Maj + glisser. Molette : zoom.',
  },
  addShape: {
    title: 'Ajouter une forme',
    what: 'Les formes de base sont les briques de tous tes modèles.',
    when: 'Dès que tu veux créer un volume : un socle, une plaque, un plot, une décoration…',
    how: 'Clique sur une forme dans la bibliothèque. Elle est ajoutée au centre du plateau, ou à côté si la place est prise.',
    result: 'Un nouvel objet sélectionné, posé sur le plateau (Z = 0).',
    printing: 'Une forme posée à plat sur une grande face s’imprime plus facilement qu’une forme posée sur une pointe.',
  },
  move: {
    title: 'Déplacer',
    what: 'Change la position d’un objet sur le plateau.',
    when: 'Pour placer des objets les uns par rapport aux autres.',
    how: 'Glisse l’objet pour le déplacer sur le plateau, ou tire sur une flèche colorée pour suivre un seul axe (rouge = X, vert = Y, bleu = Z). Pour une valeur exacte, saisis la position dans le panneau de droite.',
    result: 'L’objet se déplace par pas réguliers si le magnétisme est activé.',
    mistakes: 'Un objet soulevé au-dessus du plateau flotte : il ne pourra pas être imprimé sans support. Utilise « Poser sur le plateau ».',
    shortcut: 'M • flèches du clavier (Maj = ×10) • Page haut/bas pour Z • Alt pendant le glisser = sans magnétisme',
  },
  rotate: {
    title: 'Tourner',
    what: 'Fait pivoter un objet autour d’un axe.',
    when: 'Pour orienter une pièce, ou la coucher sur une face plus stable pour l’impression.',
    how: 'Tire sur l’un des anneaux colorés. Chaque anneau tourne autour de son axe (rouge = X, vert = Y, bleu = Z). Les angles sont arrondis au pas choisi (15° par défaut).',
    result: 'L’objet tourne autour de son centre et reste posé à la même hauteur.',
    printing: 'L’orientation influence la solidité et le besoin de supports : les couches sont plus fragiles quand on tire dans le sens de la hauteur.',
    shortcut: 'R',
  },
  scale: {
    title: 'Redimensionner (échelle)',
    what: 'Étire ou réduit un objet. L’échelle multiplie la taille d’origine de la forme.',
    when: 'Pour ajuster rapidement la taille à l’œil. Pour une cote précise, préfère les champs « Dimensions ».',
    how: 'Tire sur un cube coloré pour étirer selon un axe, ou sur le cube central (glisser vers le haut/bas) pour tout agrandir proportionnellement.',
    result: 'La taille finale est affichée en millimètres.',
    mistakes: 'Étirer une sphère ou un cylindre déforme aussi les courbes (ovale). Pour un cylindre plus grand, change plutôt son diamètre.',
    shortcut: 'E',
  },
  dimensions: {
    title: 'Dimensions précises',
    what: 'Les paramètres d’une forme (longueur, diamètre, épaisseur…) en millimètres.',
    when: 'Dès qu’une pièce doit avoir une taille exacte : pour s’emboîter, se visser, contenir un objet.',
    how: 'Tape la valeur puis Entrée. Les flèches haut/bas du clavier modifient la valeur pas à pas. La virgule et le point sont acceptés.',
    result: 'La forme est recalculée ; sa base reste posée sur le plateau.',
    printing: 'Une paroi doit mesurer au moins 2 à 3 fois le diamètre de la buse (0,8 à 1,2 mm avec une buse de 0,4 mm).',
  },
  duplicate: {
    title: 'Dupliquer',
    what: 'Crée une copie identique des objets sélectionnés, légèrement décalée.',
    when: 'Pour répéter un élément (plots, pieds, trous…).',
    how: 'Sélectionne un ou plusieurs objets puis clique sur Dupliquer.',
    result: 'La copie est sélectionnée : tu peux la déplacer tout de suite.',
    shortcut: 'Ctrl + D • Ctrl + C puis Ctrl + V',
  },
  delete: {
    title: 'Supprimer',
    what: 'Retire les objets sélectionnés du projet.',
    when: 'Pour enlever une forme inutile.',
    how: 'Sélectionne puis clique sur Supprimer. Tu peux toujours annuler.',
    result: 'Les objets verrouillés ne sont pas supprimés.',
    shortcut: 'Suppr',
  },
  drop: {
    title: 'Poser sur le plateau',
    what: 'Descend (ou remonte) l’objet pour que son point le plus bas touche le plateau (Z = 0).',
    when: 'Après une rotation, ou si un objet flotte ou s’enfonce sous le plateau.',
    how: 'Sélectionne l’objet puis clique sur « Poser ».',
    result: 'L’objet repose exactement sur le plateau.',
    printing: 'Une pièce doit toucher le plateau pour que la première couche accroche.',
    shortcut: 'Fin',
  },
  center: {
    title: 'Centrer sur le plateau',
    what: 'Place la sélection au milieu du plateau (en X et Y), sans changer sa hauteur.',
    when: 'Avant l’export, pour une pièce bien placée au centre de l’imprimante.',
    how: 'Sélectionne puis clique sur « Centrer ».',
    result: 'Le centre de la sélection est en X = 0, Y = 0.',
  },
  undo: {
    title: 'Annuler / Rétablir',
    what: 'Revient en arrière ou refait une action. L’onglet Historique liste toutes les étapes.',
    when: 'Dès qu’une manipulation ne te convient pas : rien n’est définitif.',
    how: 'Clique sur Annuler, ou sur une étape de l’historique pour y revenir directement.',
    result: 'Le projet retrouve son état précédent.',
    shortcut: 'Ctrl + Z • Ctrl + Y (ou Ctrl + Maj + Z)',
  },
  snap: {
    title: 'Magnétisme de la grille',
    what: 'Arrondit les déplacements et les tailles au pas choisi (1 mm par défaut).',
    when: 'Garde-le activé pour obtenir des cotes rondes. Désactive-le pour un placement libre.',
    how: 'Clique sur l’aimant, et choisis le pas à côté. Maintenir Alt pendant un glisser le désactive temporairement.',
    result: 'Les objets se déplacent par sauts réguliers.',
  },
  text: {
    title: 'Texte en relief',
    what: 'Crée des lettres en 3D (nom, numéro, étiquette) avec une police intégrée.',
    when: 'Pour une plaque de porte, un porte-clés personnalisé, une étiquette.',
    how: 'Clique sur « Texte en relief », écris ton texte, règle la hauteur des lettres et l’épaisseur du relief, puis valide. Tu pourras le modifier plus tard avec « Modifier le texte ».',
    result: 'Un objet posé sur le plateau, déplaçable comme les autres. Position, rotation et échelle sont conservées quand tu modifies le texte.',
    mistakes: 'Des lettres trop petites ou trop fines (moins de 0,8 mm de trait) s’impriment mal. Les lettres sont des pièces séparées : pose-les sur une plaque pour qu’elles tiennent ensemble.',
    printing: 'Texte gravé (en creux) : indisponible tant que la soustraction n’est pas validée.',
  },
  technical: {
    title: 'Éléments techniques',
    what: 'Pièces utilitaires d’une seule pièce : rondelle / entretoise, écrou hexagonal, plaque à trous de vis, test de tolérance.',
    when: 'Pour fixer, espacer ou assembler des pièces, ou calibrer le jeu de ton imprimante.',
    how: 'Clique sur « Éléments techniques », choisis la pièce, renseigne les cotes. Le jeu (tolérance) ajouté aux trous vient du profil de ton imprimante : tu peux le changer.',
    result: 'Un vrai solide troué, modifiable ensuite avec « Modifier les cotes ».',
    mistakes: 'Pas de filetage généré (peu fiable à 0,4 mm). Un trou sans jeu est souvent trop serré une fois imprimé : fais d’abord un test de tolérance.',
  },
  svg: {
    title: 'Importer un SVG',
    what: 'Transforme un dessin vectoriel (logo, silhouette) en pièce 3D extrudée.',
    when: 'Pour reproduire un logo ou une forme dessinée dans Inkscape ou un autre logiciel.',
    how: 'Clique sur « Importer un SVG » (ou glisse le fichier sur la vue 3D), choisis la largeur finale et l’épaisseur, puis valide.',
    result: 'Un objet extrudé ; les trous du dessin sont conservés. Tu peux changer largeur et épaisseur ensuite.',
    mistakes: 'Seules les formes remplies sont reprises : un simple trait n’a pas d’épaisseur. Convertis les traits en formes dans ton logiciel de dessin. Les dégradés, images et textes SVG sont ignorés (convertis le texte en chemins).',
  },
  printCheck: {
    title: 'Vérifier avant d’imprimer',
    what: 'Analyse ton projet et repère les problèmes courants : maillage ouvert, dépassement du plateau, parois fines, surplombs, objets flottants, recouvrements.',
    when: 'Avant chaque export, et après chaque grosse modification.',
    how: 'Ouvre l’onglet « Vérifier » et lance la vérification. Clique sur un problème pour le voir en couleur dans la vue 3D, lire l’explication et suivre les étapes de correction.',
    result: 'Une liste classée par gravité. « Constat certain » = mesuré ; « Estimation » = approximation à confirmer dans ton slicer.',
    mistakes: 'Une liste vide ne veut pas dire que l’objet est imprimable : seul ton slicer (et un test d’impression) le confirme.',
    printing: 'Les corrections automatiques sont annulables avec Ctrl + Z.',
  },
  export: {
    title: 'Exporter en STL',
    what: 'Crée le fichier que lit ton slicer (OrcaSlicer, Cura, PrusaSlicer, Elegoo Cura).',
    when: 'Quand ton modèle est terminé.',
    how: 'Choisis ce que tu exportes (tout ou la sélection) et le format. Le STL binaire est plus léger : c’est le format conseillé.',
    result: 'Un fichier .stl en millimètres, avec toutes les transformations appliquées.',
    mistakes: 'Un STL ne contient que la forme finale (un maillage) : garde ton projet FormaLab pour pouvoir le modifier plus tard.',
    printing: 'Des objets qui se chevauchent sont exportés comme des volumes séparés, non fusionnés : certains slicers les combinent, d’autres non. La vraie fusion (Union) existe mais reste non validée tant que Manifold n’a pas été testé. L’onglet « Vérifier » signale les recouvrements.',
  },
  save: {
    title: 'Sauvegarde',
    what: 'Ton projet est enregistré automatiquement dans ce navigateur, quelques instants après chaque modification.',
    when: 'Tu peux aussi enregistrer à tout moment avec le bouton ou Ctrl + S.',
    how: 'Le statut en haut indique la dernière sauvegarde.',
    result: 'Le projet complet (formes, dimensions, positions, couleurs) reste modifiable après réouverture.',
    mistakes: 'Les données vivent dans ce navigateur : vider les données du site les efface. Exporte régulièrement une copie (.formalab.json) depuis « Mes projets ».',
  },
  view: {
    title: 'Vues et caméra',
    what: 'Change ton point de vue sans modifier le modèle.',
    when: 'Pour vérifier un alignement (vue de face, de dessus…).',
    how: 'Clique sur une face du cube d’orientation, ou utilise les touches 1 à 7. « Ortho » supprime l’effet de perspective : pratique pour aligner. F recadre sur la sélection.',
    result: 'La caméra pivote en douceur vers la vue choisie.',
    shortcut: '1 face • 2 arrière • 3 gauche • 4 droite • 5 dessus • 6 dessous • 7 perspective • O ortho • F recadrer',
  },
  boolean: {
    title: 'Combiner les objets (union, soustraction, intersection)',
    what: 'Calcule un vrai solide à partir de plusieurs objets : Union (fusion), Soustraction (le premier objet sélectionné moins les suivants), Intersection (partie commune).',
    when: 'Pour percer un trou, creuser une cavité, fusionner des pièces en un seul volume ou découper une forme.',
    how: 'Sélectionne le premier objet (celui à garder), puis Maj + clic sur les autres. Choisis l’opération dans « Combiner les objets ». Les objets doivent être des solides fermés.',
    result: 'Un seul objet remplace la sélection, vérifié (solide fermé, volume > 0). Annulable avec Ctrl + Z. Si le moteur n’est pas disponible, les boutons sont grisés et la raison est affichée.',
  },
  mirror: {
    title: 'Symétrie (miroir)',
    what: 'Retourne la sélection comme dans un miroir selon l’axe X, Y ou Z. Pour plusieurs objets, l’ensemble est retourné autour de son centre commun.',
    when: 'Pour obtenir la pièce gauche à partir de la pièce droite, ou retourner une flèche, un texte, une forme asymétrique.',
    how: 'Sélectionne un ou plusieurs objets puis choisis « Selon X », « Selon Y » ou « Selon Z » dans la section Symétrie.',
    result: 'L’objet reste posé sur le plateau et ses faces restent bien orientées : le fichier exporté est valide. Annulable avec Ctrl + Z.',
  },
  align: {
    title: 'Aligner et répartir',
    what: 'Aligne plusieurs objets sur un même bord (gauche, avant, bas…) ou sur leur centre commun, ou les espace régulièrement.',
    when: 'Pour mettre des plots en ligne, centrer un trou sur une plaque, ou répartir des pieds à égale distance.',
    how: 'Sélectionne au moins deux objets (Maj + clic), puis choisis un bouton de la grille Aligner. « Répartir » demande au moins trois objets : les deux extrêmes ne bougent pas.',
    result: 'Les objets se déplacent sans changer de taille. Une seule action dans l’historique.',
  },
  importStl: {
    title: 'Importer un fichier STL',
    what: 'Ajoute au projet un modèle venant d’un autre logiciel ou d’un site de modèles (format .stl).',
    when: 'Pour modifier, combiner, redimensionner ou réimprimer un modèle existant.',
    how: 'Clique sur « Importer un fichier STL » ou glisse le fichier sur la zone 3D. Le modèle est centré et posé sur le plateau.',
    result: 'FormaLab vérifie le maillage et te prévient s’il est ouvert, incohérent ou dans une unité douteuse. Un STL n’a pas d’historique de conception : tu peux le déplacer, le tourner, le redimensionner et le dupliquer, mais pas changer ses cotes d’origine une par une. Le modèle est enregistré dans ton projet.',
  },
};
