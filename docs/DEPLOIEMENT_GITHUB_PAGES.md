# Mettre FormaLab 3D en ligne sur GitHub Pages (sans programmer)

Tout se fait dans le navigateur, sur github.com. Compte gratuit, aucune installation. Durée : 15 à 20 minutes la première fois.

> **Honnêteté** : ce déploiement n'a jamais été exécuté par l'assistant (pas d'accès à GitHub). Le workflow est écrit et vérifié syntaxiquement (YAML valide), mais **ton premier passage est le premier vrai test**. Si quelque chose est rouge, envoie-moi le texte de l'erreur.

## Avant de commencer
- L'archive `formalab-3d-v0.7.0.zip`.
- Un compte GitHub (https://github.com/signup).

## Étapes
1. **Décompresse** l'archive sur ton ordinateur. Tu obtiens un dossier `formalab-3d`.
2. Sur GitHub : **+** (en haut à droite) → **New repository**. Nom : `formalab-3d`. Laisse **Public**. Ne coche rien d'autre. **Create repository**.
3. Sur la page du dépôt vide : lien **uploading an existing file**.
4. Ouvre le dossier `formalab-3d` et sélectionne **tout son contenu** (pas le dossier lui-même). Glisse-le dans la page GitHub.
   - Le dossier `.github` (caché sous Mac/Linux, parfois sous Windows) **doit** être envoyé : il contient le workflow. Active « Afficher les éléments cachés » (Windows : onglet Affichage ; Mac : Cmd + Maj + point).
   - Si GitHub refuse un glisser-déposer de dossiers, envoie d'abord les fichiers, puis crée `.github/workflows/deploy.yml` à la main : **Add file → Create new file**, tape `.github/workflows/deploy.yml` comme nom, colle le contenu du fichier.
   - Attends la fin du téléversement, puis **Commit changes**.
5. **Settings → Pages → Build and deployment → Source : GitHub Actions**.
6. Onglet **Actions**. Le workflow « Tests et déploiement GitHub Pages » démarre seul (sinon : clique dessus → **Run workflow**). Compte 5 à 10 minutes.
7. Il comporte **trois tâches** :
   - **verifier** (tests, build, tests de bout en bout) : si elle est **rouge**, le site n'est **pas** publié.
   - **validation-manifold** : tests stricts des opérations booléennes. **Elle ne bloque pas la publication**, mais si elle est rouge, ça veut dire que les booléens ne sont **pas validés** ; ouvre-la, lis le **résumé**, télécharge le **rapport** (section *Artifacts* : `rapport-validation-manifold`) et envoie-le moi.
   - **deployer** : publie le site.
8. L'adresse du site apparaît dans la tâche **deployer** : `https://TON-PSEUDO.github.io/formalab-3d/`.
9. Ouvre le site, puis **Installer** l'application (Chrome/Edge) si tu veux l'utiliser hors ligne.

## Mettre à jour plus tard
Dépose la nouvelle archive de la même façon : dans le dépôt, **Add file → Upload files** (mêmes noms = remplacement), **Commit changes** : le site se met à jour tout seul. Tes projets (stockés dans ton navigateur) ne sont pas effacés. Fais une sauvegarde générale avant, par prudence.

## Si GitHub Actions n'est pas utilisable
Sur un ordinateur avec Node.js 22 : dans le dossier, `npm install`, puis `npm run build`. Le dossier `dist/` est le site complet, à copier sur n'importe quel hébergeur statique.

## Problèmes fréquents
| Message / symptôme | Cause probable |
|---|---|
| Page 404 sur l'adresse | Pages pas réglé sur « GitHub Actions » (étape 5), ou déploiement pas terminé. |
| Rien dans l'onglet Actions | Le dossier `.github` n'a pas été envoyé (étape 4). |
| `npm install` échoue | Réseau GitHub momentanément indisponible : **Re-run all jobs**. |
| Tâche « deployer » en attente d'approbation | Settings → Environments → github-pages : retire la protection de branche si elle bloque `main`. |
| Le site ne se met pas à jour sur mon téléphone | Ferme complètement l'application, rouvre-la en ligne (deux fois). |
