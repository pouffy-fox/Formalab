# KNOWN_ISSUES — problèmes connus et limitations

## Limitations assumées (phase 1)
- **Pas d'opérations booléennes** : des objets qui se chevauchent sont exportés comme des coques séparées dans le même STL.
  Le comportement des slicers face à des coques qui se recouvrent n'est PAS validé (certains les combinent, d'autres non).
  Blocage : Manifold (WASM) n'a pas pu être installé (environnement de développement sans réseau).
- Rotation et échelle par poignées : un objet à la fois. Plusieurs objets sélectionnés : déplacement uniquement.
- L'échelle déforme les courbes (une sphère étirée devient un ellipsoïde) : comportement normal, expliqué dans l'aide.
- Historique d'annulation conservé pendant la session uniquement (le projet, lui, est sauvegardé en continu).
- Les données vivent dans le navigateur : vider les données du site efface les projets (sauvegarde générale disponible).

## Limitations assumées (phase 2)
- Import STL exécuté sur le fil principal (pas encore de Web Worker) : un fichier de plusieurs centaines de milliers de
  triangles peut figer l'interface quelques secondes. Limite stricte : 2 millions de triangles.
- Un maillage importé n'est pas réparé automatiquement : les défauts sont signalés, pas corrigés.
- Un objet importé dupliqué est stocké deux fois dans les fichiers de projet JSON (partagé en mémoire seulement).
- La taille d'un objet importé se règle selon ses axes propres (avant rotation).
- Seuls les fichiers .stl sont importables (OBJ / 3MF : phase 5).

## Limitations assumées (phase 3)
- **Booléens non validés** : voir MANIFOLD.md. Résultat destructif (annulable), pas encore d'objets booléens non destructifs.
- (Résolu en 0.4.0) Réponses de l'assistant désormais conservées. Limite : la correspondance se fait par nom de pièce ; une pièce
  renommée à la main est tout de même retrouvée (identifiant), mais ajouter des pièces à la main à l'assemblage ne les rattache pas.
- Sans soustraction, les creux (boîte, pot, anneau) sont obtenus par assemblage de pièces qui se touchent / se chevauchent ;
  l'export STL contient donc des coques séparées qui se recouvrent : NON fusionnées, comportement des slicers non vérifié ; la vérification les signale.
- Historique d'annulation non conservé entre deux sessions d'édition.
- Tutoriels : le texte suppose le panneau Propriétés visible ; sur téléphone, il faut ouvrir les panneaux (indice fourni).

## À faire plus tard (demandé)
- (Fait en 0.6.0 : Web Worker d'import, partage des maillages.)

## Non vérifié
- **Import dans un slicer réel** (OrcaSlicer, Cura, PrusaSlicer, Elegoo Cura) : non testé, pas d'accès à ces logiciels.
  Le STL est vérifié par programme (étanche, orienté, dimensions et volume exacts). Procédure dans README.md.
- **Typage de l'interface React** : `@types/react` était absent de l'environnement ; seul le noyau + moteur 3D est
  vérifié par `tsc` (`npm run typecheck:core`, sans erreur). `npm run typecheck` (complet) a été lancé en session 4 :
  toutes les erreurs restantes proviennent de l'absence des types React/Node (`key`, JSX, `props`) ; deux vraies erreurs
  ont été corrigées. Une validation complète reste à faire avec `@types/react` installé :
  il est non bloquant dans la CI tant qu'il n'a pas été validé. L'interface est en revanche testée en conditions réelles (E2E).
- Navigateurs testés : Chromium (headless, rendu logiciel SwiftShader) uniquement. Safari / Firefox / vrais appareils
  Android et iOS : à tester.
- Le workflow GitHub Actions n'a pas été exécuté (il exige désormais Manifold : première exécution = premier vrai test des booléens) (pas d'accès à GitHub depuis l'environnement).
- `package-lock.json` absent (impossible de le générer sans réseau) : la CI utilise `npm install`.

## Défauts connus mineurs
- Mobile (< 560 px) : la barre d'outils défile horizontalement ; Enregistrer / Exporter / Aide restent visibles en tête.
- Le panneau d'aide recouvre une partie de la vue sur petit écran (fermable).
- Hit-test du cube d'orientation : corrigé (faces arrière masquées). À surveiller sur Safari.

## Corrigés (pour mémoire)
- Rectangle blanc dans la vue 3D (calque du panneau d'aide) → `contain: paint` + défilement interne.
- Préférence perdue si la page est fermée < 300 ms après le changement → écriture immédiate.

## Limitations assumées (phase 4)
- Parois fines, surplombs, flottants et empilements sont des **estimations** (échantillonnage de rayons, boîtes englobantes) ; les
  mesures (volume, plateau, maillage ouvert) sont des constats certains. Aucune garantie d'imprimabilité ; aucun slicer testé.
- Analyse complète ignorée au-delà de 300 000 triangles (note affichée). Calcul sur le thread principal (Web Worker à faire).
- Pas de génération de supports ni d'orientation automatique. Le recouvrement de coques est signalé, jamais corrigé sans Union validée.
- La localisation 3D dessine des traits (contours, croix) ; elle est effacée dès que le projet change ou qu'on quitte l'onglet.

## Limitations assumées (phase 5)
- 3MF/OBJ : structure vérifiée par nos tests (ZIP/CRC, XML, comptes de sommets et triangles), jamais ouverts dans un slicer réel.
- Texte : une seule police (DejaVu Sans Bold), pas de crénage, 147 caractères ; les caractères absents sont remplacés par « ? » avec avertissement.
  Les lettres sont des solides séparés (poser sur une plaque). Texte gravé impossible sans soustraction validée.
- SVG : traits sans remplissage, dégradés, <use>, texte SVG, CSS externe ignorés ; règle de remplissage pair-impair uniquement ; courbes aplaties
  en segments ; fichier limité à 5 Mo ; un SVG très détaillé peut produire beaucoup de triangles.
- Les chevauchements de contours d'un même chemin (au lieu d'un vrai union) donnent un résultat pair-impair.
- Éléments techniques : pas de filetage ; trous lisses polygonaux (40–64 côtés).
- Les cédilles ç/Ç de la police ont été détachées du corps de la lettre (contours qui se chevauchaient dans la police d'origine).

## Limitations assumées (0.6.0)
- Le Worker ne couvre que l'import STL et la vérification ; l'export, l'import SVG, le texte et les booléens restent sur le fil principal.
  Si le Worker échoue au démarrage, repli sur le fil principal (pas d'annulation).
- L'import STL en Worker n'a pas de pourcentage (une seule étape) : spinner + Annuler.
- Booléens réversibles : les objets d'origine alourdissent le projet (stockés dans le résultat) ; la mécanique est testée avec un moteur simulé, le calcul réel reste à valider.
- Partage des maillages au stockage et à la mémoire des duplicatas ; l'historique d'annulation conserve des références (pas de copie).

## Limitations assumées (0.7.0)
- **Booléens toujours non validés** ; texte gravé non développé (plan dans MANIFOLD.md).
- Import 3MF : extension « production » refusée, couleurs/matériaux ignorés, plusieurs objets recentrés individuellement ; jamais testé avec un fichier de slicer. Import OBJ : jamais testé avec un fichier de logiciel tiers (matériaux/UV ignorés).
- Accessibilité : vérifiée par script uniquement ; aucun test avec lecteur d'écran ; l’utilisation de la zone 3D au clavier seul n’a pas été évaluée (la liste « Objets » est un contrôle HTML standard).
- Sur téléphone, les panneaux latéraux sont repliés par défaut (boutons « Formes » / « Propriétés »).
- Performances mobiles : mesure indicative seulement (voir TESTS.md) ; un modèle de plusieurs centaines de milliers de triangles reste lent sur un téléphone modeste.
- Non développés (voir AUDIT_CAHIER_DES_CHARGES.md) : bibliothèque personnelle, défis/compétences/temps passé, mesure de distances, regroupement, synchronisation Drive, révolution/chanfrein/creusage/répétitions, tutoriels avancés, plus de 4 créations guidées, mode apprentissage des créations guidées, choix de police.
- L'historique d'annulation n'est conservé que pendant la session.
