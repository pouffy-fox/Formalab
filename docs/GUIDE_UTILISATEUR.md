# Guide d'utilisation de FormaLab 3D (débutant)

FormaLab 3D te permet de dessiner des objets en 3D et de les préparer pour ton imprimante. Tout fonctionne dans le navigateur, gratuitement, sans compte. Une fois le site ouvert une première fois, il fonctionne aussi **sans connexion**.

> **Important** : tes projets sont enregistrés **dans ce navigateur, sur cet appareil**. Si tu vides les données du site, ils disparaissent. Fais régulièrement une **sauvegarde générale** (voir plus bas).

## 1. Premiers pas
1. Sur l'accueil, clique **Nouveau projet**, donne un nom.
2. Dans l'éditeur, le plateau gris représente ton imprimante (Neptune 4 Pro : 225 × 225 mm par défaut).
3. Ajoute une forme avec les boutons de la barre d'outils (cube, pavé, cylindre…).
4. Sélectionne-la : le panneau **Propriétés** (à droite) te laisse saisir les dimensions en millimètres et la position.
5. Ton travail est enregistré automatiquement. Le bouton **Enregistrer** force l'enregistrement.

**Conseil** : lance le tutoriel **Apprendre la modélisation → Ma première forme** (5 minutes).

## 2. Se déplacer dans la vue 3D
- Souris : clic gauche glissé **dans le vide** = tourner la vue (sur un objet = déplacer l'objet) ; molette = zoom ; clic droit ou clic molette glissé (ou Maj + glisser dans le vide) = déplacer la vue. Maj/Ctrl + clic ajoute un objet à la sélection.
- Tactile : un doigt = tourner ; deux doigts = zoom et déplacement.
- Le **cube d'orientation** en haut à droite change de point de vue. Les boutons de vue (dessus, face…) sont dans la barre d'outils. **Persp./Ortho** bascule le type de projection.
- **Ctrl/Cmd + Z** annule, **Ctrl/Cmd + Y** (ou Maj + Z) rétablit. Le bouton « Raccourcis » liste tous les raccourcis.

## 3. Modifier des objets
Déplacer, tourner, redimensionner, dupliquer, copier-coller, symétrie, aligner, répartir, centrer, poser sur le plateau, verrouiller, masquer, supprimer. Chaque action peut être annulée. L'onglet **Historique** permet de revenir à n'importe quelle étape de la session.

## 4. Texte, SVG, pièces techniques
- **Texte en relief** : taille, épaisseur, espacement. Une seule police. Le texte est un objet à poser sur ta pièce.
- **Importer un SVG** (dessin, logo) : il devient une forme extrudée. Seuls les contours remplis sont pris en compte.
- **Pièces techniques** : rondelle, écrou hexagonal (sans filetage), plaque à trous, test de tolérance. Le **jeu** vient du profil de ton imprimante.
- **Importer un modèle** : STL, OBJ ou 3MF. Un STL est un « filet » de triangles : il ne contient **pas** l'historique de conception ; tu peux le déplacer, le redimensionner, le dupliquer, l'assembler avec d'autres formes, mais pas modifier ses cotes d'origine.

## 5. Création guidée
Menu **Création guidée** : porte-clés, boîte avec couvercle, support de téléphone, pot. Réponds aux questions : le modèle est généré, tu peux l'ouvrir et le modifier. Si tu changes les réponses plus tard, FormaLab te propose de régénérer en **conservant** tes retouches manuelles ou en les **écrasant**.

## 6. Combiner des objets (union, soustraction, intersection)
Dans **Propriétés → Combiner les objets**. **Statut actuel : fonction non validée.** Elle dépend de la bibliothèque Manifold, qui n'a pas encore été testée (voir `MANIFOLD.md`). Si le moteur n'est pas disponible, les boutons sont grisés et la raison est affichée. Tant que ce n'est pas validé :
- des objets qui se **chevauchent** ne sont **pas fusionnés** : ils restent des coques séparées dans le fichier ;
- l'onglet **Vérifier** te le signale.

## 7. Vérifier avant d'imprimer
Onglet **Vérifier** (ou carte « Vérification avant impression » de l'accueil).
- **Constats certains** : dépassement du plateau, objet sous le plateau, maillage ouvert, arêtes non manifold, faces dégénérées, normales incohérentes.
- **Estimations** (marquées comme telles) : parois fines, surplombs, objets flottants.
- **Corrections** : jamais appliquées sans ton accord ; tu vois ce qui change.
- Cette analyse **ne garantit pas** que l'impression réussira : ouvre toujours le fichier dans ton slicer.
- Pour les très gros modèles (> 300 000 triangles), certaines analyses sont ignorées ; la liste « Analyses NON réalisées » les indique.

## 8. Exporter
Bouton **Exporter** : STL binaire (recommandé), STL ASCII, OBJ, 3MF ; portée : tout le projet (objets visibles) ou uniquement la sélection. Le STL est un seul fichier ; OBJ et 3MF gardent un objet distinct par forme. Pour obtenir un STL par pièce, sélectionne chaque pièce et exporte-la à tour de rôle. Les dimensions sont en **millimètres**. Ouvre ensuite le fichier dans ton slicer (Elegoo Cura, OrcaSlicer, PrusaSlicer, Cura). Procédure de test : `docs/TEST_SLICER_NEPTUNE4PRO.md`.

## 9. Projets, sauvegardes
- **Mes projets** : recherche, favoris, dossiers, duplication, renommage, **corbeille** (suppression définitive confirmée).
- **Exporter un projet** : fichier `.formalab.json`, rouvrable via « Importer un projet » (un import ne remplace jamais un projet existant).
- **Sauvegarde générale** : tous les projets + préférences + progression des tutoriels. La **restauration** n'écrase rien : si un projet existe déjà avec un contenu différent, il est ajouté en copie « (restauré) ».
- Mises à jour de l'application : tes projets ne sont jamais effacés.

## 10. Paramètres
Thème clair/sombre, taille du texte, réduction des animations, **niveau** (débutant / intermédiaire / avancé, modifiable à tout moment sans rien perdre), explications automatiques, pas de déplacement et de rotation, magnétisme, grille, axes, cotes, **profils d'imprimante** (plateau, hauteur, buse, couche, matériau, jeu d'assemblage, marge) ; plusieurs imprimantes possibles.

## 11. Installer l'application et l'utiliser hors ligne
Sur Chrome/Edge : icône « Installer » dans la barre d'adresse (proposée par le navigateur ; non testée sur appareil réel). Sur téléphone : menu du navigateur → « Ajouter à l'écran d'accueil ». Ouvre une fois le site en ligne pour qu'il se mette en cache. Les mises à jour arrivent à l'ouverture suivante quand tu es connecté.

## 12. Que faire en cas de problème ?
| Symptôme | Que faire |
|---|---|
| Le fichier ne s'importe pas | Lis le message : format non pris en charge, fichier vide ou trop gros (2 millions de triangles max). |
| Boutons « Combiner » grisés | Moteur Manifold indisponible ou non validé (voir `MANIFOLD.md`). |
| Dimensions bizarres dans le slicer | Vérifie que le slicer est en millimètres. |
| Projets disparus | Restaure ta dernière **sauvegarde générale**. |
| Rien ne se met à jour | Recharge la page deux fois en ligne ; en dernier recours, désinstalle puis réinstalle l'application (les projets sont conservés tant que les données du site ne sont pas effacées). |

## 13. Ce qui n'existe pas encore
Bibliothèque personnelle, défis, mesure de distances, texte gravé, regroupement, révolution, chanfrein, objets creux automatiques, synchronisation Google Drive, tutoriels avancés. Voir `AUDIT_CAHIER_DES_CHARGES.md`.
