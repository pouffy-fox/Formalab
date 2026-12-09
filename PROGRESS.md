# PROGRESS — état réel du développement

_Dernière mise à jour : 2026-12-06 (session 4)_

## Environnement de développement de l'assistant
- Pas d'accès réseau : `npm install`, CDN et GitHub sont bloqués. Outils disponibles : React 19, esbuild, TypeScript,
  tsx, Playwright + Chromium, sharp, react-icons. **Three.js, Manifold et Vite indisponibles.**
- `node_modules` du projet = lien symbolique vers `/opt/npm-tools/node_modules` (à ne pas livrer).

## Phase 1 — TERMINÉE et testée
Voir ROADMAP.md (détail) et TESTS.md (preuves). Unitaires 21/21, E2E 18/18, `tsc` noyau 0 erreur.

## Phase 2 — TERMINÉE sauf booléens (bloqués)
| Élément | État |
|---|---|
| Union / Soustraction / Intersection | 🔒 bloqué : Manifold indisponible sans réseau |
| Symétrie X/Y/Z (1 ou plusieurs objets, normales conservées) | ✅ store + UI + tests unitaires + E2E |
| Alignement (min/centre/max par axe) et répartition (≥ 3) | ✅ store + UI + tests unitaires + E2E |
| Import STL → objet `mesh` (bouton, glisser-déposer, carte d'accueil, avertissements, taille, sauvegarde, export) | ✅ |
| Duplication, historique, annuler/rétablir | ✅ (phase 1) |

Résultats session 4 : unitaires 28/28, E2E 24/24, `tsc` noyau 0 erreur.

## Fichiers créés (session 3)
Écran éditeur, accueil, projets, paramètres, App, main, styles, index.html, manifeste, icônes, build, serve,
service worker, backup.ts (+ test), scénario E2E, workflow, documentation.

## Erreurs rencontrées et corrigées
- Tube/anneau/étoile dégénérés aux paramètres extrêmes → bornes des rayons intérieurs.
- Rectangle blanc (calque du panneau d'aide) → `contain: paint`.
- Clic du cube d'orientation intercepté par la face arrière → `backface-visibility: hidden`.
- Préférences perdues en cas de fermeture rapide → écriture immédiate.
- Bouton Exporter invisible sur mobile → réordonnancement de la barre d'outils.

## Session 4 (2026-12-06)
- `Panels.tsx` : `MeshProps` (objet importé : fichier, triangles, état fermé/ouvert, taille → échelle avec proportions,
  position, rotation), `MirrorTools`, `AlignTools`, bouton « Importer un fichier STL », icône des objets importés.
- `Editor.tsx` : import par sélecteur et glisser-déposer (plusieurs fichiers), refus des non-STL, toasts d'avertissement,
  invite d'import quand on vient de « Modifier un modèle existant » (`#/editeur/ID?import=1`, paramètre retiré ensuite).
- `Home.tsx` : carte « Modifier un modèle existant » activée. `App.tsx` : transmet `?import=1` à l'éditeur.
- `help.ts` : fiches `mirror`, `align`, `importStl`. `styles.css` : grille d'alignement, zone de dépôt.
- Corrigé : `Promise<void>` de `alert` (common.tsx), typage des dossiers (Projects.tsx).

## Phase 3 — TERMINÉE (sauf tutoriels booléens)
| Élément | État |
|---|---|
| Glossaire | ✅ unitaires + E2E |
| Explications contextuelles | ✅ |
| Moteur de tutoriels (`src/pedagogy/tutorials.ts`, `TutorialRunner`) | ✅ 7 tests unitaires (pilotage d'un vrai EditorStore) |
| Interface : `TutorialPanel`, écran `#/tutoriels`, surbrillance `.tuto-target`, indices, passer, quitter, reprise | ✅ E2E |
| Progression sauvegardée (`settings.tutorials`, incluse dans les sauvegardes générales) | ✅ |
| 4 tutoriels : première forme, plaque et cylindre, symétrie et alignement, percer un trou (indisponible sans Manifold) | ✅ / 🔒 |
| Création guidée (`src/core/guided/templates.ts`, `EditorStore.addParts`, écran `#/creation`) : 4 modèles | ✅ 6 tests unitaires + E2E |

## Manifold / booléens — PRÉPARÉ, NON VALIDÉ
Voir `MANIFOLD.md`. Écrit : adaptateur, contrôle des résultats, `booleanSelected`, interface, build (copie du wasm), cache hors ligne,
workflow avec `REQUIRE_MANIFOLD=1`, 5 tests de vrais calculs + 1 étape E2E. **Aucun calcul Manifold exécuté** : 5 tests unitaires
« ignorés » et 1 étape E2E « non exécutée » (affichés comme tels). À valider via la CI GitHub.

Résultats session 5 : unitaires 45 réussis + 5 ignorés (Manifold), E2E 27/27 + 1 non exécutée, `tsc` noyau 0 erreur.

## Session 5 (2026-12-06)
- Booléens : voir ci-dessus. Corrigé en passant : le test de reprise a révélé que l'historique n'est pas conservé au rechargement
  (normal) ; l'étape « Annuler » du tutoriel se valide sur l'allongement du futur et son indice demande une modification préalable.

## Session 6 (2026-12-07) — version 0.4.0
- Phase 4 terminée : moteur (`src/core/print/{spatial,checks,fixes}.ts`), onglet Vérifier, surbrillance 3D (`Renderer.setOverlay`),
  corrections annulables, export informé. Assistant guidé persistant + régénération (`src/core/guided/regenerate.ts`,
  `EditorStore.planGuided/regenerateGuided`, `GuidedEdit.tsx`). Tests : unitaires 59 + 5 ignorés, E2E 29/29 + 1 non exécutée, tsc noyau 0 erreur.
- Reste à faire : tutoriel « Vérifier avant d'imprimer », Web Worker, partage des maillages, booléens non destructifs, phases 5 et 6.

## Session 7 (2026-12-07) — version 0.5.0
- Phase 5 terminée (voir CHANGELOG). Tests : unitaires 72 + 5 ignorés, E2E 32/32 + 1 non exécutée.
- Restent (priorité 2) : Web Worker (import STL, analyses) avec progression/annulation, partage des maillages dupliqués, gestion > 300 000 triangles,
  booléens non destructifs ; puis phase 6 (finalisation).

## Session 8 (2026-12-07) — version 0.6.0
- Priorité 2 faite : Web Worker + progression/annulation, `skipped` pour gros modèles, partage des maillages, booléens réversibles.
- Tests : unitaires 76 + 5 ignorés, E2E 33/33 + 1 non exécutée.
- Reste : phase 6 (finalisation : accessibilité, performances mobiles, documentation utilisateur, audit), validation Manifold par l'utilisateur (GitHub Actions).

## Prochaine action exacte (voir la fin du fichier, Session 10) — ancien : (0.6.0 : commencer la phase 6) (0.5.0 : phase 5 faite ; commencer par le Web Worker puis le partage des maillages) (mise à jour 0.4.0 : la phase 4 est faite ; commencer par la phase 5)
1. **Utilisateur** : pousser le dépôt sur GitHub, lire le résultat de la CI (voir `MANIFOLD.md`) et me transmettre le journal en cas d'échec.
2. **Phase 4 — Impression 3D** : vérification avant impression (maillage fermé, volume d'impression, parois fines, surplombs, base
   à plat, objets flottants), orientation, rapport lisible, profils d'imprimante (déjà en place).
3. Ensuite : Web Worker d'import, partage des maillages dupliqués, objets booléens non destructifs, puis phases 5 et 6.

## Session 9 (2026-12-07) — phase 6 en cours (vers 0.7.0)
- FAIT : audit d'accessibilité automatisé `tests/e2e/a11y.mjs` (50 états : 6 écrans + éditeur + onglets + dialogues × clair/sombre × bureau/mobile) →
  0 bouton sans nom, 0 champ sans étiquette, 0 cible < 24 px, 0 contraste insuffisant, focus dans les dialogues + Échap + piège de Tab (`useDialogFocus`), h1 dans l'éditeur.
- FAIT : import OBJ/3MF (STL/OBJ/3MF via Worker, deflate relu ; E2E 34/34 + 1). À FAIRE : tests anciens projets ; workflow Manifold non bloquant pour le déploiement ; modèles de test slicer ;
  guides FR (utilisateur, déploiement GitHub Pages, Manifold pas à pas) ; audit cahier des charges ; docs de suivi ; ZIP formalab-3d-v0.7.0.zip.

## Session 10 (2026-12-08) — phase 6 TERMINÉE, version 0.7.0 livrée
- FAIT : tests de compatibilité des anciens projets (7) ; workflow en 3 tâches ; modèles de test slicer ; guides FR (utilisateur, déploiement, slicer) ; MANIFOLD.md pas à pas + plan texte gravé ;
  audit complet du cahier des charges ; carte d'accueil « Vérification » réparée (elle était encore grisée « Phase 4 ») ; progression des tutoriels sur l'accueil ; mesure de performance indicative ; suivi mis à jour.
- Résultats : unitaires 86/91 (5 ignorés Manifold), E2E 35 + 1 non exécutée, a11y 0 problème.
- **Prochaine action exacte** : (1) l'utilisateur exécute le workflow GitHub et envoie le rapport `rapport-validation-manifold` ; (2) si Manifold passe : valider les booléens (README, AUDIT, tutoriel « Percer un trou »), puis texte gravé (plan dans MANIFOLD.md) ;
  (3) l'utilisateur teste les modèles dans son slicer (docs/TEST_SLICER_NEPTUNE4PRO.md) et envoie les anomalies ; (4) ensuite seulement : fonctionnalités manquantes de l'audit (bibliothèque, défis, mesure…).
