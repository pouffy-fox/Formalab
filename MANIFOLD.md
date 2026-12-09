# MANIFOLD — opérations booléennes (union, soustraction, intersection)

**État honnête : le code est écrit et préparé, mais les calculs Manifold n'ont JAMAIS été exécutés.**
L'environnement de développement de l'assistant n'a pas accès au réseau : `manifold-3d` n'a pas pu être téléchargé.
Les fonctionnalités booléennes ne doivent donc pas être considérées comme terminées tant que le workflow GitHub n'a pas
affiché tous les tests en vert (voir « Critères de validation »).

## Ce qui est en place

| Élément | Fichier | Rôle |
|---|---|---|
| Dépendance | `package.json` (`manifold-3d ^3.0.0`) | téléchargée par `npm install` sur GitHub |
| Moteur | `src/core/geometry/manifoldEngine.ts` | charge Manifold (WebAssembly) à la demande, calcule union / soustraction / intersection |
| Contrôle des résultats | `src/core/geometry/boolean.ts` | refuse les opérandes ouverts, les résultats vides ou non fermés (messages en français) |
| Disponibilité | `src/core/geometry/booleanService.ts` | état `loading / ready / unavailable` lu par l'interface |
| Action d'édition | `EditorStore.booleanSelected()` | remplace la sélection par UN objet maillage, annulable en une étape |
| Interface | panneau Propriétés → « Combiner les objets » | boutons grisés avec la raison affichée si le moteur est indisponible |
| Build | `scripts/build.mjs` | copie `manifold.js` + `manifold.wasm` dans `dist/manifold/` |
| Hors ligne | `scripts/sw.template.js` (liste générée) | `dist/manifold/*` est mis en cache par le service worker |
| Tests unitaires | `tests/unit/boolean.test.ts` | partie A (logique, toujours exécutée) ; partie B (vrais calculs, exécutée si la lib est présente) |
| Test E2E | `tests/e2e/scenario.mjs` | plaque 60×25×4 percée d'un Ø5, export STL, rechargement, annulation ; WASM servi hors ligne |
| CI | `.github/workflows/deploy.yml` | tâche « validation-manifold » : `REQUIRE_MANIFOLD=1`, lib absente, test ignoré ou .wasm manquant = **échec visible** (sans bloquer la mise en ligne) |

## Pourquoi le WASM n'est pas « bundlé »
Le glue JS et le `.wasm` sont copiés tels quels dans `dist/manifold/` et chargés par `import(url)` seulement quand on
ouvre le panneau « Combiner » : pas de risque pour le build esbuild, aucun téléchargement tant qu'on n'en a pas besoin,
et fonctionnement hors ligne (le service worker précharge ces fichiers). GitHub Pages sert `.wasm` en `application/wasm`,
ce qui permet la compilation en flux.

## Critères de validation (à vérifier après le premier passage de la CI)
1. Étape « Vérifier que Manifold est bien installé » : verte, version affichée.
2. Tests unitaires : **0 test ignoré** (`# skipped 0`) ; les 5 tests « Manifold : … » passent
   (volumes exacts : plaque percée 6000 − aire du polygone × 4, union 3000, intersection 1000 ; genre 1 ; STL relu).
3. Build : `Manifold trouvé : …` puis `ls dist/manifold` montre un `.wasm`.
4. E2E : l'étape « soustraction réelle » est ✔ (et non ○), l'étape PWA confirme les fichiers servis hors connexion.

## Risques connus (non vérifiables ici)
- L'API exacte de `manifold-3d` (`new Manifold(mesh)` / `Manifold.ofMesh`, `add / subtract / intersect`, `getMesh()`)
  est écrite d'après la documentation 3.x ; une divergence de version se verrait immédiatement dans les tests Manifold.
- Le fichier d'entrée résolu par `import.meta.resolve('manifold-3d')` doit être le glue ESM : si le paquet exposait un
  autre fichier, le build échouerait (avec `REQUIRE_MANIFOLD=1`) ou le chargement signalerait « indisponible ».
- Booléens **réversibles** depuis la 0.6.0 (opérandes conservés dans la recette, `ungroupBoolean` / `recomputeBoolean`) ; le calcul booléen lui-même s'exécute encore sur le fil principal (pas de Web Worker).

## Le workflow depuis la version 0.7.0
Trois tâches (voir `.github/workflows/deploy.yml`) :
- **verifier** : types du noyau, tests unitaires, build, E2E. Bloque la mise en ligne si elle échoue.
- **validation-manifold** : mêmes tests en mode **strict** (`REQUIRE_MANIFOLD=1`) ; **ne bloque pas** la mise en ligne, mais reste **rouge** en cas d'échec, écrit un résumé et joint les journaux (`rapport-validation-manifold`). Un échec n'est donc jamais masqué.
- **deployer** : publie si « verifier » est vert.

Si la bibliothèque est présente, `npm test` et le E2E exécutent déjà les vrais calculs dans « verifier » ; le mode strict ajoute l'interdiction d'ignorer un test.

## Valider Manifold pas à pas (sans programmer)
1. Mets le projet sur GitHub (voir `docs/DEPLOIEMENT_GITHUB_PAGES.md`) et ouvre l'onglet **Actions**.
2. Ouvre l'exécution la plus récente, puis la tâche **validation-manifold**.
3. Elle est **verte** ? Ouvre le **résumé** en bas de la page de l'exécution : « # skipped 0 » et « # fail 0 » doivent apparaître. Télécharge `rapport-validation-manifold` et vérifie dans `02-unitaires.log` les 5 tests « Manifold : … » (ok) et dans `04-e2e.log` l'étape « soustraction réelle » (✔, pas ○).
4. Elle est **rouge** ? Télécharge le rapport et envoie-moi `02-unitaires.log` (et `04-e2e.log` s'il existe) : ne touche à rien d'autre.
5. Test manuel sur ton site déployé : nouveau projet → ajoute un **Pavé droit** (60 × 25 × 4) et un **Cylindre** (Ø 5, hauteur 10), centre le cylindre sur la plaque, sélectionne les deux (Maj + clic), **Combiner → Soustraire**. Le trou doit être visible depuis le dessus.
6. Exporte en STL, ouvre `docs/TEST_SLICER_NEPTUNE4PRO.md` et fais le test n° 3 avec **ton** fichier : trou visible, 60 × 25 × 4 mm.
7. **Seulement alors** les booléens peuvent être déclarés validés (je mettrai à jour AUDIT, KNOWN_ISSUES et le tutoriel « Percer un trou »).

## Plan : texte gravé après validation de la soustraction
Prérequis : étapes 1 à 6 ci-dessus réussies.
1. Réutiliser `buildText` (relief) comme **outil de découpe** : le texte est positionné dans la face supérieure d'un objet cible avec une profondeur de gravure (≥ 0,4 mm, `TEXT_LIMITS.minDepth`) et dépasse de 0,01 mm vers l'extérieur pour éviter une face coplanaire.
2. Créer un objet booléen réversible (recette `boolean` : cible − texte) : l'objet cible et le texte restent modifiables, comme pour les booléens existants (`recomputeBoolean`, `ungroupBoolean`).
3. Contrôles : volume final = volume cible − volume gravé (tolérance 1 %), résultat étanche, avertissement si lettres < 1,2 mm de trait ou profondeur > moitié de l'épaisseur de la cible ; vérification d'impression existante.
4. Tests : unitaires avec la vraie bibliothèque (cible 40×20×4, texte « OK » de 8 mm, gravure 1 mm) ; E2E ; puis test slicer manuel (couches visibles, lettres creuses).
5. Interface : option « Gravé dans un objet » dans la boîte de dialogue Texte, désactivée tant que le moteur n'est pas disponible. **Ne sera pas livré avant la validation de la soustraction.**

## Ancienne procédure de déploiement (voir désormais docs/DEPLOIEMENT_GITHUB_PAGES.md)
Tout se fait dans le navigateur, sur github.com, sans rien installer.
1. Crée un compte gratuit sur https://github.com.
2. Clique sur **+** (en haut à droite) → **New repository**. Nom : `formalab-3d`. Laisse **Public**. Clique **Create repository**.
3. Dans le dépôt vide, clique **uploading an existing file**. Décompresse d'abord `formalab-3d.zip` sur ton ordinateur,
   puis glisse **le contenu** du dossier `formalab-3d` (pas le dossier lui-même ; le dossier caché `.github` doit y être) dans la page.
   Si ton explorateur de fichiers cache `.github`, active « afficher les éléments cachés ».
   Clique **Commit changes**.
4. Active le déploiement : **Settings** → **Pages** → *Build and deployment* → **Source : GitHub Actions**.
5. Va dans l'onglet **Actions**. Le workflow « Tests et déploiement GitHub Pages » démarre seul (sinon : clique dessus →
   **Run workflow**). Attends 5 à 10 minutes.
6. Lis le résultat :
   - **Pastille verte** : tout est validé, y compris Manifold. Ton site est en ligne à l'adresse
     `https://TON-PSEUDO.github.io/formalab-3d/` (affichée dans l'étape « deploy »).
   - **Pastille rouge** : clique sur l'étape en rouge, copie les dernières lignes du journal et envoie-les moi : je corrige.
7. Sur le site, ouvre un projet, ajoute un pavé et un cylindre, sélectionne le pavé puis (Maj + clic) le cylindre,
   et clique **Soustraire** dans « Combiner les objets » : le cylindre doit percer le pavé.

**Si GitHub Actions ne peut pas être utilisé** (compte restreint, par exemple) : sur un ordinateur avec Node.js 22,
ouvre un terminal dans le dossier du projet et tape `npm install`, puis `REQUIRE_MANIFOLD=1 npm test`, puis
`REQUIRE_MANIFOLD=1 npm run build`. Le dossier `dist/` obtenu est le site complet : copie-le sur n'importe quel hébergeur statique.
