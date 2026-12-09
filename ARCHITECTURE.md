# ARCHITECTURE

## Pile technique
| Rôle | Choix | Raison |
|---|---|---|
| Interface | React 19 + TypeScript | demandé, écosystème mature |
| Build | esbuild (`scripts/build.mjs`) | rapide, sans configuration ; Vite indisponible hors ligne lors du développement |
| Rendu 3D | moteur WebGL2 maison (`src/viewer/`) | Three.js indisponible hors ligne ; moteur minimal, testé, remplaçable |
| Géométrie | noyau TypeScript maison (`src/core/geometry/`) | primitives fermées et testées ; **Manifold (WASM) prévu pour les booléens (phase 2)** |
| Stockage | IndexedDB (`src/core/storage/backend.ts`) | données volumineuses, hors ligne |
| Icônes | react-icons (jeu Lucide) | licence MIT/ISC, tree-shaking |
| PWA | service worker généré au build | cache versionné, n'affecte jamais IndexedDB |

## Principe central
**L'affichage ne fabrique jamais de géométrie.** Le noyau produit des maillages indexés fermés (`Mesh`) ;
le moteur de rendu affiche exactement ces maillages avec les mêmes matrices que l'export STL
(`src/core/project/scene.ts`). Les normales lissées et arêtes (`src/viewer/renderData.ts`) sont purement visuelles.

## Arborescence
```
src/
  core/                       ← aucune dépendance à React ni au DOM (testable sous Node)
    math/        vec3, mat4 (matrices colonne, Euler X→Y→Z en degrés)
    geometry/    mesh (bbox, transformations, analyse topologique, soudure),
                 triangulate (oreilles), generators (pavé, extrusion, révolution),
                 shapes (catalogue des 17 formes + paramètres + niveaux)
    project/     model (format de projet, migration, fichier portable), scene (matrices, maillages monde, export)
    editor/      store (état immuable, annuler/rétablir, interactions continues)
    storage/     backend (IndexedDB / mémoire), projects (dépôt), settings, backup (sauvegarde générale)
    printers/    profils (Neptune 4 Pro par défaut)
    io/          stl (export binaire/ASCII, lecture), importStl (import + analyse + avertissements)
  viewer/        camera (orbite, vues), renderer (WebGL2), picking (rayons), gizmo (poignées), controls (souris/tactile)
  pedagogy/      help.ts (fiches des outils), glossary.ts (glossaire + recherche), tutorials.ts (tutoriels + TutorialRunner)
  ui/            services (singletons), components (champs, dialogues, viewport, panneaux), screens (accueil, projets, éditeur, paramètres, glossaire)
scripts/         build, serve, icons, modèle du service worker
tests/unit/      node:test + tsx
tests/e2e/       scénario de validation Playwright
```

## Modèle de données
- `ProjectRecord` (IndexedDB, magasin `projects`) = métadonnées (nom, dates, favori, dossier, corbeille, miniature) + `doc`.
- `ProjectDoc` = `{ formatVersion, objects[] }`. Un objet `primitive` conserve **forme d'origine + paramètres + transformation
  + couleur + visibilité + verrouillage** : le projet reste entièrement modifiable.
- Union discriminée `SceneObject` = `PrimitiveObject | MeshObject` (STL importé : maillage local centré, `meshKey` pour le cache GPU, encodé en base64 dans les fichiers JSON). `boolean` (opération non destructive) viendra avec Manifold.
- Toute évolution du format : incrémenter `PROJECT_FORMAT_VERSION` et compléter `migrateDoc()`.
- Schéma IndexedDB : ne jamais supprimer de magasin dans `onupgradeneeded`.

## Coordonnées
Millimètres, Z vers le haut, origine au centre du plateau. La position d'un objet est le centre de sa boîte locale.
Rotation : X puis Y puis Z autour des axes du monde (R = Rz·Ry·Rx). Matrice objet = T·R·S.
Une transformation miroir inverse l'ordre des triangles (normales toujours sortantes).

## Historique
Document immuable : chaque opération crée un nouveau document ; la pile d'annulation stocke des références (150 étapes).
Un glisser de poignée = `beginInteraction` / `previewDoc` / `endInteraction` = une seule étape.

## Extension prévue
- Phase 2 : `src/core/geometry/manifold.ts` (adaptateur Manifold en Web Worker), objets `boolean` qui référencent leurs
  opérandes (non destructif), objets `mesh` (STL importé, stockés dans le doc).
- Le moteur de rendu peut être remplacé par Three.js sans toucher `core/` : seules `viewer/` et `ui/components/Viewport.tsx` en dépendent.
- Synchronisation : implémenter un `StorageBackend` distant ; conflits gérés via `updatedAt` + copie « (conflit) ».

## Phase 3 — ajouts
- `core/guided/templates.ts` : gabarits de création guidée (données + calculs purs) ; `EditorStore.addParts` les insère en une entrée d'historique.
- `core/geometry/boolean.ts` (contrôle des résultats) / `manifoldEngine.ts` (WASM, chargé à la demande depuis `dist/manifold/`) / `booleanService.ts` (état de disponibilité) ; `EditorStore.booleanSelected`.
- `pedagogy/tutorials.ts` : étapes avec `check(ctx)` pur ; `TutorialRunner` observe l'EditorStore ; l'interface (`TutorialPanel`) ne fait qu'afficher et surligner `[data-testid]`.
- Progression : `AppSettings.tutorials` (dans IndexedDB, donc dans les sauvegardes générales).

## Phase 4 (0.4.0)
- `src/core/print/spatial.ts` : BVH de triangles, lancer de rayons, croisements de surfaces. `checks.ts` : `checkPrint(objects, {printer})` → rapport
  (problèmes avec gravité, certitude, localisation en segments monde, correction). `fixes.ts` : `applyPrintFix` (pur). Purs, testés sans navigateur.
- `Renderer.setOverlay` dessine les traits sans test de profondeur ; `PrintCheckPanel` (UI) ; `EditorStore.applyFix` = 1 entrée d'historique.
- `ProjectDoc.guided?: GuidedInstance[]` (réponses + état généré de chaque pièce). `src/core/guided/regenerate.ts` : `planRegeneration` (pur) et
  `applyRegeneration`. Le store les expose (`planGuided`, `regenerateGuided`). `migrateDoc` conserve `guided`.

## Phases 5-6 (0.5.0 à 0.7.0)
- `core/profile/` (extrusion, SVG), `core/text/` (police intégrée), `core/technical/` (éléments), `core/io/{formats,importMesh,importStl,zip}.ts` (exports OBJ/3MF, imports STL/OBJ/3MF, ZIP stocké/deflate).
- `MeshObject.recipe?` (text | svg | technical | boolean) : paramètres conservés pour modifier l'objet ; la recette booléenne contient ses opérandes (`docToJSON` imbriqué).
- Maillages partagés : table `meshes` + `mesh: {ref}` dans le JSON ; `migrateDoc` la relit en partageant les tableaux.
- Web Worker (`src/workers/geometry.worker.ts`, 2e point d'entrée esbuild) : messages `import {fileName, buffer}` et `check` (progression) ; `src/ui/workerClient.ts` l'arrête pour annuler, repli sur le fil principal.
- Accessibilité : `useDialogFocus` (dialogues), jetons CSS `--accent-ink`, `.sr-only`.
- Routage : `#/editeur/<id>?import=1|tuto=<id>|onglet=verifier`.
- CI : `.github/workflows/deploy.yml` (verifier / validation-manifold / deployer).
