# ROADMAP

Légende : ✅ fait et testé · 🟡 partiel · ⏳ à faire · 🔒 bloqué (dépendance indisponible)

## Phase 1 — Fondations ✅
Architecture ✅ · Interface principale ✅ · Moteur 3D ✅ · Plateau virtuel ✅ · Caméra ✅ · Formes primitives (17) ✅ ·
Sélection ✅ · Déplacement ✅ · Rotation ✅ · Redimensionnement ✅ · Dimensions précises ✅ · Sauvegarde locale ✅ · Export STL ✅
Bonus livrés en avance : annuler/rétablir + historique, PWA hors ligne, thèmes, niveaux, profils d'imprimantes, sauvegarde générale.

## Phase 2 — Véritable modélisation
- 🟡 Union / Soustraction / Intersection : code, interface, build, hors ligne, CI et tests ÉCRITS (voir `MANIFOLD.md`) ;
  **calculs réels non exécutés** (pas de réseau ici) → validés seulement quand la CI GitHub affiche 0 test ignoré.
  Reste à faire : objets `boolean` non destructifs, calcul en Web Worker.
- ✅ Alignement (min/centre/max par axe), répartition (≥ 3 objets)
- ✅ Duplication
- ✅ Symétrie (miroir) X/Y/Z, un ou plusieurs objets, faces correctement orientées
- ✅ Historique, annuler/rétablir
- ✅ Import STL (objets `mesh`) : bouton, glisser-déposer, carte « Modifier un modèle existant », analyse et avertissements,
  redimensionnement, sauvegarde, export
- 🟡 Tests géométriques (primitives ✅ ; booléens 🔒)

## Phase 3 — Apprentissage ✅ (sauf tutoriels booléens, en attente de Manifold)
- ✅ Glossaire (43 définitions, recherche, catégories, renvois, accessible depuis l'accueil et le panneau d'aide)
- ✅ Explications contextuelles (fiches d'outils : à quoi ça sert, quand, comment, résultat) ; fiches symétrie, alignement, import, combiner
- ✅ Tutoriels interactifs dans le vrai éditeur : consigne, mise en évidence (bouton pulsant), validation automatique, indices
  (sur demande + automatique après 25 s), passer une étape, progression sauvegardée et reprise
- ✅ Parcours débutant : « Ma première forme » → « Plaque et cylindre » → « Symétrie et alignement »
- 🔒 « Percer un trou (soustraction) » : affiché comme **indisponible** tant que Manifold n'est pas chargé
- ✅ Création guidée : porte-clés, boîte avec couvercle, support de téléphone, pot de fleurs (vraies formes modifiables)
- 🟡 Premiers modèles paramétriques : paramétrés au moment de la création ; les réponses de l'assistant ne sont pas
  conservées ensuite (voir KNOWN_ISSUES). Idée : stocker le gabarit dans le projet pour le régénérer.

## Prévu pour plus tard (demandé)
- Web Worker pour les imports STL volumineux (et pour les booléens).
- Partage des maillages entre objets dupliqués dans les fichiers de projet : table `meshes` dédupliquée par `meshKey`,
  objets référençant la clé ; migration `migrateDoc` compatible avec l'ancien format.

## Phase 4 — Impression 3D ✅ (0.4.0, estimations clairement signalées ; orientation automatique et supports : plus tard)
Profils (🟡 édition existante), Neptune 4 Pro ✅, analyse des dimensions / volume d'impression, vérification des maillages
(🟡 `analyzeTopology` existe dans le noyau), avertissements, recommandations.

Intitulé initial : Fonctionnalités avancées.
Fait : texte en relief, import SVG, extrusion de profils, éléments techniques, tolérances, OBJ / 3MF. Reste : texte gravé (soustraction non validée), assemblages avancés.
Texte en relief/gravé, import SVG, extrusion de profils, éléments techniques, assemblages, tolérances, OBJ / 3MF.

## Phase 6 — Finalisation
Livrée en 0.7.0 : import OBJ/3MF ✅ · accessibilité 🟡 (script, pas de lecteur d'écran) · compatibilité des anciens projets ✅ (tests) · mobile 🟡 (émulé) · performances 🟡 (mesure indicative) ·
documentation FR ✅ · déploiement GitHub Pages 🟡 (procédure + workflow, jamais exécutés) · modèles de test slicer ✅ (générés ; slicers non testés) · audit du cahier des charges ✅.
Restent : validation Manifold (🔶), tests slicer réels, synchronisation Google Drive ❌, bibliothèque personnelle ❌, défis/compétences ❌, mesure ❌, texte gravé ❌ (après Manifold).
