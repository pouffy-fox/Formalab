# TESTS — tests réalisés et résultats

_Dernière exécution : 2026-12-08 (0.7.0)_

## Tests unitaires — `npm test` (0.7.0) → **86 réussis, 5 ignorés (Manifold, volontairement affichés « NON EXÉCUTÉ »), 0 échec**
`tests/unit/geometry.test.ts`
- Les 17 formes : solide fermé, 2-variété, orientation cohérente, aucun triangle dégénéré, volume positif, caractéristique
  d'Euler (2, ou 0 pour tore/tube/anneau).
- Les 17 formes aux paramètres minimaux et maximaux : toujours étanches.
- Volumes et dimensions exacts : pavé 60×25×4 = 6000 mm³, cylindre, sphère, tube, cube, pyramide, prisme.
- Maillages locaux centrés ; miroir sans inversion des normales ; aller-retour des angles d'Euler ; inversion de matrice ;
  triangulation d'un polygone concave ; aller-retour STL binaire et ASCII (étanchéité, volume, boîte englobante).

`tests/unit/editor.test.ts`
- Ajout posé sur le plateau, placement sans chevauchement, annuler/rétablir/saut dans l'historique, glisser = 1 étape,
  hauteur modifiée → base conservée, duplication / copier-coller / verrouillage, poser après rotation, export du pavé
  (dimensions exactes), migration de documents corrompus, dépôt de projets complet (sauvegarde, renommage, duplication,
  corbeille, purge, export/import), paramètres (bornes, Neptune 4 Pro toujours présente), sauvegarde générale non destructive.

`tests/unit/phase2.test.ts`
- Symétrie d'une flèche (dimensions, pose sur le plateau, étanchéité et volume positif après export), symétrie de deux
  objets autour du centre commun, alignement et répartition, aller-retour export STL → import, avertissements (maillage
  ouvert, fichier vide, modèle minuscule), objet `mesh` dans la sauvegarde / le fichier de projet / la sauvegarde générale,
  migration d'un maillage corrompu.

`tests/unit/glossary.test.ts`
- Identifiants uniques, renvois et fiches d'outils existants ; recherche insensible aux accents/casse, terme prioritaire,
  recherche dans les définitions, filtre par catégorie.

`tests/unit/tutorials.test.ts` (7)
- Structure des tutoriels, cibles de surbrillance présentes dans l'interface (analyse des sources), validation de « Ma première forme »,
  « Plaque et cylindre », « Symétrie et alignement », reprise / indice / passer, tutoriel booléen indisponible puis disponible,
  progression sanitisée.
`tests/unit/guided.test.ts` (6)
- Chaque pièce de chaque modèle fermée (valeurs par défaut, minimales, maximales, invalides), posé / centré / 1 entrée d'historique,
  dimensions et export STL, anneau du porte-clés soudé avec trou libre, boîte jointive avec jeu de couvercle, support soudé et dans
  le volume de la Neptune 4 Pro, réponses bornées.
`tests/unit/boolean.test.ts` (2 réussis + 5 ignorés)
- Réussis : refus d'opérandes ouverts / résultats vides ou invalides, `booleanSelected` avec moteur factice (remplacement, annulation).
- **Ignorés tant que `manifold-3d` est absent** : plaque percée (étanche, genre 1, volume, 60×25×4, STL relu), union, intersection,
  soustraction sans recouvrement / multiple, opérande ouvert. Exécutés et obligatoires en CI (`REQUIRE_MANIFOLD=1`).

## Vérification des types — `npm run typecheck:core` → **0 erreur** (noyau + moteur 3D + tests)

## Test de bout en bout — `npm run test:e2e` → **27 / 27 étapes réussies, 1 non exécutée (soustraction réelle : Manifold indisponible ici)** (Chromium headless, SwiftShader)
Scénario de validation du cahier des charges :
1 ✅ nouveau projet · 2 ✅ pavé 60×25×4 · 3 ✅ cylindre Ø5 · 4 ✅ positionné à travers le pavé ·
**5 ⏳ soustraction (phase 2, non disponible)** · 6 ✅ visualisation · 7 ✅ annuler/rétablir (boutons + Ctrl+Z/Y) ·
8 ✅ sauvegarde · 9-10 ✅ fermeture, réouverture, projet et paramètres retrouvés (avec miniature) ·
11 ✅ longueur passée à 70 mm · 12 ✅ export STL · 13 ✅ STL étanche, 70 × 25 × 4 mm, 7000 mm³, posé à Z = 0 ·
**14 ⏳ import dans un slicer : à faire manuellement**.
Étapes supplémentaires : glisser une poignée à la souris (contrainte d'axe, magnétisme, une seule annulation) ; orbite,
zoom molette, vue de dessus par le cube ; export ASCII complet ; Mes projets (dupliquer, corbeille, restaurer, rechercher) ;
thème sombre et niveau conservés après rechargement ; mobile 390 px sans défilement horizontal + tiroir des propriétés ;
PWA hors connexion (service worker, rechargement sans serveur) ; aucune erreur JavaScript.
Phase 2 : aligner deux objets (bords gauches confondus, une entrée d'historique) puis annuler ; symétrie X puis annuler ;
« Modifier un modèle existant » → import du STL exporté à l'étape 12 (12 triangles, fermé) ; taille portée à 140 mm
avec proportions (échelle × 2), enregistrement, rechargement, maillage retrouvé ; export → STL étanche 140 × 50 × 8 mm ;
fichier .txt refusé avec un message.
Phase 3 : tutoriel « Ma première forme » (surbrillance, indice, validation, quitter / reprendre à l'étape 3/6, passer, annuler,
rétablir, enregistrer, fin) ; tutoriel booléen indisponible + bouton désactivé ; création guidée d'une boîte (dimensions annoncées
= dimensions du STL exporté, 5 pièces modifiables) ; soustraction réelle (exécutée seulement avec Manifold ; sinon boutons grisés vérifiés) ;
fichiers `dist/manifold/*` servis hors ligne (si présents).
Phase 3 : glossaire depuis l'accueil (≥ 40 entrées), recherche « echelle » → « Échelle », renvoi « Support » depuis
« Surplomb », filtre Impression 3D, lien Glossaire depuis le panneau d'aide de l'éditeur.
Captures : `tests/e2e/output/`.

## Tests manuels (à compléter par l'utilisateur)
| Test | Résultat |
|---|---|
| Import du STL dans OrcaSlicer / Cura / PrusaSlicer / Elegoo Cura | non réalisé |
| Installation PWA sur Android / iOS | non réalisé |
| Tactile réel (pincement, rotation) | non réalisé |

## Phase 4 (0.4.0)
`tests/unit/print.test.ts` (10 tests) : cube sain sans erreur, volume Neptune 4 Pro + correction clampBed + annulation, sous le plateau /
flottant + corrections, empilement (info), parois fines (0,3 mm erreur, 0,5 mm avertissement), surplombs / contact, maillage ouvert /
inversé + retournement, recouvrements / inclusion / contact, assemblages guidés jamais présentés comme fusionnés, objets masqués / tri.
`tests/unit/guided.test.ts` (+4) : réponses persistées après JSON + migration, régénération annulable en une étape, conflit (préserver /
écraser, apparence conservée), déplacement d'ensemble sans conflit + pièce supprimée recréée.
E2E (29/29 + 1 non exécutée) : onglet Vérifier (avertissement, localisation, correction + Ctrl+Z) ; assistant rouvert (conflit, écraser,
annuler / rétablir, rechargement). **Non testé** : aucun slicer réel ; Manifold (5 tests unitaires + 1 étape E2E non exécutés).

## Phase 5 (0.5.0)
`tests/unit/phase5.test.ts` (13 tests) : extrusion (trou, concave, hauteur invalide), texte (fermé, dimensions, centrage, lettres à trous, accents,
multi-lignes, bornes, TOUS les caractères pris en charge), SVG (formes, courbes, arcs, trous, erreurs/avertissements), OBJ, 3MF (CRC, XML, comptes),
éléments techniques (volumes exacts, jeu appliqué, refus des cas impossibles). E2E : 32/32 + 1 non exécutée (texte créé/modifié/annulé, SVG,
exports 3MF/OBJ relus, élément technique enregistré/rouvert). Non testé : slicers réels ; Manifold.

## Optimisations (0.6.0)
Unitaires : modèle > 300 000 triangles (`skipped` renseigné, progression), partage des maillages (taille JSON, mémoire partagée), compatibilité ancien format,
booléen réversible avec **moteur simulé** (recette, JSON, recalcul, séparation, annulation). E2E 33/33 + 1 non exécutée (worker.js réellement demandé).
**Non testé** : annulation d'un calcul long en conditions réelles (pas de test E2E chronométré), Manifold, slicers.

## Phase 6 (0.7.0) — exécutés le 2026-12-08
- **Unitaires : 91 tests = 86 réussis, 0 échec, 5 ignorés** (les 5 ignorés = Manifold, jamais exécutés).
  - `compat.test.ts` (7) : anciens projets (sans `guided`/`recipe`, maillages en ligne), document corrompu / non objet, format futur (avertissement), aller-retour idempotent,
    import d'un ancien fichier projet (nouvel identifiant, rien d'écrasé), restauration d'une ancienne sauvegarde sans écraser un projet modifié.
  - `phase5.test.ts` (+3) : import OBJ, import 3MF (unités, matrices, composants, erreurs), 3MF compressé deflate fait à la main.
- **E2E (Chromium, rendu logiciel) : 35 étapes réussies, 1 NON EXÉCUTÉE** (soustraction réelle : Manifold absent). Nouveau : import OBJ + 3MF multi-objets, carte d'accueil → onglet Vérifier.
- **Audit d'accessibilité automatisé** (`node --import tsx tests/e2e/a11y.mjs`) : 50 états, 0 problème sur nom accessible, étiquettes, taille des cibles, contraste (calcul automatique), focus des dialogues. **Pas de lecteur d'écran**, pas d'audit WCAG complet.
- **Typage** : `npm run typecheck:core` sans erreur. `npm run typecheck` (interface) : erreurs uniquement dues aux types React/Node absents de l'environnement (non bloquant en CI).
- **Mesure indicative** (`tests/perf/mobile.mjs`, Chromium de bureau, CPU ralenti ×4, 390×844, rendu logiciel — **pas un appareil réel**) : accueil 0,45 s ; import STL 3 968 triangles 0,4 s ; 32 040 : 2,1 s ; 65 024 : 3,7 s ; vérification d'impression de ces 3 sphères : 2,8 s. Les imports se font dans un Worker (interface non chronométrée pendant le calcul). Extrapolation prudente : un modèle de 300 000 triangles peut prendre une dizaine de secondes sur un téléphone modeste.
- **Modèles de test slicer** : générés et vérifiés fermés/dimensionnés par le script ; leur ouverture dans un slicer n'est **pas** testée.

### Tests NON exécutés (à faire par l'utilisateur)
| Test | État |
|---|---|
| Workflow GitHub / déploiement Pages | non exécuté |
| Manifold (5 unitaires + 1 E2E) | non exécuté — voir MANIFOLD.md |
| Slicers (Orca, Cura, Prusa, Elegoo Cura) avec STL/OBJ/3MF | non exécuté — voir docs/TEST_SLICER_NEPTUNE4PRO.md |
| Impression réelle sur Neptune 4 Pro | non exécuté |
| Safari, Firefox, Android, iOS, installation PWA réelle, tactile réel, lecteur d'écran | non exécuté |
| Mise à jour réelle d'un site déployé sans perte de données | non exécuté (le service worker ne touche qu'à ses propres caches ; migration testée unitairement) |
| Annulation chronométrée d'un calcul très long | non exécuté (mécanisme : arrêt du worker) |
