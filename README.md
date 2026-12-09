# FormaLab 3D

Application web de **modélisation 3D pour l'impression 3D**, entièrement en français, pensée pour les personnes
qui n'ont jamais modélisé. Gratuite, sans compte, sans API payante, installable (PWA) et utilisable hors connexion.

> État : **phases 1 à 4 terminées et testées (version 0.4.0)** (voir `PROGRESS.md`) : formes, édition, projets, export STL,
> symétrie, alignement, import STL. Les opérations booléennes (Union, Soustraction…) restent bloquées tant que la
> bibliothèque Manifold n'a pas pu être installée (voir `KNOWN_ISSUES.md`).

## Ce que l'on peut faire aujourd'hui
- Créer, renommer, dupliquer, classer en dossiers, mettre en favori, rechercher, supprimer (corbeille 30 jours) des projets.
- Ajouter 17 formes paramétrables (cube, pavé, sphère, demi-sphère, cylindre, cône, pyramide, prisme, tore, tube,
  anneau, capsule, pavé arrondi, polygone, étoile, cœur, flèche).
- Les déplacer, tourner et redimensionner avec des poignées ou en saisissant des valeurs exactes en millimètres.
- Dupliquer, copier-coller, poser sur le plateau, centrer, verrouiller, masquer.
- Annuler / rétablir, historique cliquable.
- Vues prédéfinies, cube d'orientation, perspective / orthographique, grille et magnétisme, cotes, modes plein / transparent / filaire.
- Exporter en STL binaire ou ASCII (tout le projet ou la sélection).
- Sauvegarde automatique locale (IndexedDB), miniatures, export/import d'un projet, sauvegarde générale et restauration non destructive.
- Thème clair / sombre / système, taille du texte, réduction des animations, 3 niveaux (débutant, intermédiaire, avancé).
- Profil d'imprimante Elegoo Neptune 4 Pro (225 × 225 × 265 mm) par défaut, profils personnalisables.
- Panneau pédagogique expliquant chaque outil.

## Opérations booléennes
Union, soustraction et intersection sont préparées mais **pas encore validées** : voir `MANIFOLD.md` (procédure GitHub Actions et
procédure sans programmation).

## Apprendre et créer
Accueil → « Apprendre la modélisation » (tutoriels interactifs) et « Création guidée » (porte-clés, boîte, support, pot).

## Installation (développement)
Prérequis : Node.js 20 ou plus récent.

```bash
npm install
npm run dev        # serveur de développement : http://localhost:5173/
npm test           # tests unitaires (géométrie, éditeur, stockage)
npm run build      # build de production dans dist/
npm run test:e2e   # scénario de validation complet dans Chrome (après npm run build)
                   # première fois : npx playwright install chromium
node scripts/serve.mjs   # prévisualiser dist/ sur http://localhost:4173/
```

## Déploiement sur GitHub Pages
**Pas à pas pour non-programmeur : `docs/DEPLOIEMENT_GITHUB_PAGES.md`.** Résumé :
1. Crée un dépôt GitHub et pousse ce dossier sur la branche `main`.
2. Dans le dépôt : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Chaque `push` sur `main` lance `.github/workflows/deploy.yml` : tests, build, tests dans Chrome, puis publication.
4. L'application est disponible à `https://<ton-compte>.github.io/<nom-du-depot>/`.

Tous les chemins sont relatifs : l'application fonctionne dans un sous-dossier sans configuration.

## Installation comme application (PWA)
Ouvre l'adresse publiée dans Chrome, Edge ou Safari, puis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
Après une première visite en ligne, l'application fonctionne hors connexion.

## Tester un export dans un slicer
Je n'ai pas accès à un slicer dans mon environnement : ce test reste à faire de ton côté.
1. Crée un pavé 60 × 25 × 4 mm, exporte-le en STL.
2. Ouvre le fichier dans OrcaSlicer, Cura, PrusaSlicer ou Elegoo Cura.
3. Vérifie : dimensions affichées 60 × 25 × 4 mm, aucun avertissement de maillage, pièce posée sur le plateau.
4. Note le résultat dans `TESTS.md` (section « Tests manuels »). Procédure complète et modèles prêts : `docs/TEST_SLICER_NEPTUNE4PRO.md`.

## Données et confidentialité
Tout reste dans ton navigateur (IndexedDB). Vider les données du site efface les projets : exporte régulièrement
une sauvegarde générale depuis « Mes projets ».

## Documentation
**Utilisateur** : `docs/GUIDE_UTILISATEUR.md`, `docs/DEPLOIEMENT_GITHUB_PAGES.md`, `docs/TEST_SLICER_NEPTUNE4PRO.md`, `docs/modeles-de-test/`.
**État réel** : `AUDIT_CAHIER_DES_CHARGES.md` (fait / partiel / non validé / non développé), `MANIFOLD.md`.
**Développement** : `ARCHITECTURE.md` (organisation), `ROADMAP.md` (phases), `PROGRESS.md` (état réel), `TESTS.md`, `KNOWN_ISSUES.md`, `CHANGELOG.md`.

Licence : MIT.
