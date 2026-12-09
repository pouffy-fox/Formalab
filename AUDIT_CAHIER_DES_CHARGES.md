# AUDIT DU CAHIER DES CHARGES — FormaLab 3D v0.7.0

Légende : ✅ **Fait** (testé par programme) · 🟡 **Partiel** (une partie seulement, précisée) · 🔶 **Non validé** (code écrit, jamais vérifié en conditions réelles) · ❌ **Non développé**.
« Testé » signifie : tests unitaires Node et/ou test de bout en bout dans Chromium (rendu logiciel). **Aucun slicer, aucun Safari/Firefox, aucun appareil mobile réel, aucun lecteur d'écran n'a été utilisé.**

## Synthèse honnête
- **Les opérations booléennes (union, soustraction, intersection) sont 🔶 non validées** : le code et les tests existent, mais la bibliothèque Manifold n'a jamais pu être exécutée (pas de réseau dans l'environnement de développement). Elles seront validées par ton premier passage du workflow GitHub (voir MANIFOLD.md).
- **Le scénario de validation du § 25 est donc 🟡 partiel** : les étapes 1-4, 6-12 sont testées ; l'étape 5 (soustraction réelle) est 🔶 ; l'étape 13 est vérifiée par programme sur une plaque percée par extrusion de profil (`docs/modeles-de-test/02-plaque-trou-5.*`), pas sur une soustraction ; l'étape 14 (slicer) est ❌ **à faire par toi**.
- Non développés : bibliothèque personnelle, défis et compétences, mesure de distances, synchronisation Google Drive, texte gravé, révolution/chanfrein/arrondi/creusage/répétitions, regroupement visuel, découpe, lithophanies, choix de police.

## 1. Objectif général / 2. Contraintes générales
| Point | État | Remarque |
|---|---|---|
| Application web en français pour débutants | ✅ | Interface, aide, glossaire, messages d'erreur en français. |
| Gratuite, sans API payante | ✅ | Aucune API externe. |
| Hébergement GitHub Pages | 🟡 | Workflow écrit ; **jamais exécuté** (pas d'accès à GitHub). |
| PWA installable, hors ligne | 🟡 | Service worker versionné et test hors ligne dans Chromium ✅ ; installation réelle sur téléphone/ordinateur non testée. |
| Responsive / tactile | 🟡 | Mise en page testée en 390×844 (Chromium émulé) ; pas d'appareil réel. |
| Unité par défaut : mm | ✅ | |

## 3. Design et interface
| Point | État | Remarque |
|---|---|---|
| Thèmes clair / sombre / système | ✅ | |
| Taille du texte, réduction des animations | ✅ | |
| Accessibilité | 🟡 | Audit automatisé de 50 états : 0 élément sans nom accessible, 0 champ sans étiquette, 0 cible < 24 px, 0 échec de contraste, dialogues avec piège à focus. **Pas de test au lecteur d'écran**, pas un audit WCAG complet. |

## 4. Écran d'accueil
| Point | État | Remarque |
|---|---|---|
| Nouveau projet, Mes projets, Apprendre, Création guidée, Création libre, Modifier un modèle existant, Paramètres | ✅ | |
| Vérification avant impression | ✅ | Ouvre l'onglet « Vérifier » du projet le plus récent. |
| Bibliothèque de modèles | ❌ | Carte grisée « à venir ». |
| Projets récents, favoris | ✅ | |
| Tutoriels en cours, progression | 🟡 | Tutoriels terminés / en cours et nombre de projets affichés. Pas de compétences, ni de temps passé. |
| Suggestions adaptées au niveau | 🟡 | Une suggestion fixe ; non adaptée au niveau. |

## 5. Niveaux d'utilisation
| ✅/🟡 | Débutant / intermédiaire / avancé interchangeables à tout moment ; le changement ne supprime rien (testé). Raccourcis clavier ✅. Les différences de niveau portent surtout sur les outils affichés et le détail des paramètres ; « modélisation paramétrique » : 🟡 (modèles guidés régénérables, objets booléens recalculables). |
|---|---|

## 6. Moteur de modélisation 3D
| Point | État | Remarque |
|---|---|---|
| Rendu 3D (WebGL2 maison, pas Three.js) | ✅ | Technologie « équivalente » ; choix assumé. |
| Orbite, zoom, déplacement, recentrage, vues prédéfinies, cube d'orientation | ✅ | |
| Perspective / orthographique, grille, magnétisme, pas, axes, cotes | ✅ | |
| Filaire / transparent | ✅ | |
| Sélection multiple, poignées | 🟡 | Rotation et échelle par poignées : un seul objet à la fois. |
| **Mesurer des distances** | ❌ | Non développé (les cotes de l'objet sélectionné existent). |
| Opérations sur les solides (Manifold) | 🔶 | Voir synthèse. |

## 7. Bibliothèque de formes
| Point | État | Remarque |
|---|---|---|
| Cube, pavé, sphère, demi-sphère, cylindre, cône, pyramide, prisme, tore, tube, anneau, capsule, polygone, étoile, cœur, flèche | ✅ | 16 formes paramétrables. |
| « Formes arrondies » | 🟡 | Pas de forme dédiée (sphère, capsule, tore, cœur existent ; pas d'arrondi d'angles). |
| Texte | ✅ | Relief uniquement (voir § 9). |
| Formes à partir de profils 2D | ✅ | Import SVG + extrusion. Pas d'éditeur de profil dessiné à la main. |
| Éléments techniques | 🟡 | Rondelle/entretoise, écrou hexagonal (sans filetage), plaque à trous, test de tolérance. ❌ Engrenages, vis filetées, charnières, crochets, clips, connecteurs, axes, emboîtements. |

## 8. Outils de modélisation
| Outil | État |
|---|---|
| Déplacement, rotation, redimensionnement, échelle proportionnelle, duplication, suppression, copier-coller, symétrie, alignement, centrage, distribution, placement sur le plateau, verrouillage, masquage | ✅ |
| Regroupement / dissociation (visuel) | ❌ (la dissociation d'un objet booléen existe, 🔶) |
| Union, soustraction, intersection | 🔶 |
| Extrusion de profil | ✅ |
| Perçage, découpe, cavités, parois creuses, révolution, chanfrein, arrondi, répétitions linéaire/circulaire | ❌ (perçage = soustraction, 🔶) |
| Distinction regroupement / fusion réelle | ✅ | Des coques qui se chevauchent sont signalées, jamais présentées comme fusionnées. |

## 9. Texte et personnalisation
| Point | État |
|---|---|
| Texte en relief : taille, épaisseur, espacement, positionnement | ✅ |
| Texte gravé | ❌ (dépend de la soustraction validée : plan dans MANIFOLD.md) |
| Choix de la police | ❌ (une seule police : DejaVu Sans Bold ; 147 caractères) |
| Orientation | 🟡 (rotation de l'objet texte ; pas d'orientation propre) |
| Import SVG → formes extrudées | ✅ (limites dans KNOWN_ISSUES) |
| Lithophanies | ❌ (« ultérieurement » dans le cahier des charges) |

## 10. Système pédagogique
| Point | État | Remarque |
|---|---|---|
| Aide par outil (à quoi ça sert, quand, comment, résultat, erreurs, conséquences) | ✅ | Panneau pédagogique + survol, désactivable. |
| Glossaire interactif | ✅ | 53 entrées, dont les 18 demandées. |
| Animations | ❌ | Illustrations/exemples statiques seulement. |

## 11. Académie
| Point | État | Remarque |
|---|---|---|
| Tutoriels dans le vrai éditeur, vérification des manipulations, indices, recommencer, progression sauvegardée | ✅ | 6 tutoriels (testés dans le E2E). |
| Parcours débutant complet (11 sujets) | 🟡 | Les 6 tutoriels : première forme (ajouter, déplacer, dimensions, annuler/rétablir, enregistrer), vérifier avant d'imprimer, texte en relief, plaque et cylindre, symétrie et alignement, percer un trou. Manquent notamment : comprendre l'espace 3D, manipuler la caméra, fusionner, exporter son premier modèle en tutoriel dédié |
| Parcours intermédiaire et avancé | ❌ | Aucun tutoriel (creux, assemblages, tolérances guidées, pièces techniques…). |
| Tutoriel « Percer un trou » | 🔶 | Déverrouillé seulement quand Manifold est disponible. |
| Démonstration visuelle animée | ❌ | |

## 12. Création guidée
| Point | État | Remarque |
|---|---|---|
| Mode génération rapide | 🟡 | 4 modèles : porte-clés, boîte avec couvercle, support de téléphone, pot. Ouverts et modifiables dans l'éditeur ; régénérables (mode conserver / écraser). |
| Mode apprentissage (construction pas à pas) | ❌ | Les tutoriels existent mais pas de construction guidée par création. |
| Autres créations (marque-page, support manette, organisateur, range-câbles, crochet, étiquette, plaque de prénom, emporte-pièce, séparateur, support casque, présentoir, pièce de remplacement, entretoise, engrenage) | ❌ | Entretoise : via élément technique « rondelle ». |
| Boîte : texte personnalisé, angles arrondis | ❌ | |

## 13. Assistant sans IA payante
| Questionnaires + recommandations contextuelles (plateau dépassé, paroi fine, jeu d'assemblage…) | ✅/🟡 | Questionnaires des assistants guidés ✅ ; recommandations via vérification d'impression et aide contextuelle ✅ ; pas de moteur de recommandation général. Aucune IA simulée. |
|---|---|---|

## 14. Importation
| Format | État | Remarque |
|---|---|---|
| STL (binaire et ASCII) | ✅ | Validation, soudure des sommets, rapport de topologie, worker + annulation. |
| OBJ | ✅ | Testé par aller-retour avec notre export ; **jamais avec un OBJ issu d'un logiciel tiers**. |
| 3MF | 🟡 | Testé avec notre export et des fichiers faits à la main (unités, matrices, composants, compression deflate). Extension « production » (`p:path`) refusée ; couleurs ignorées ; plusieurs objets : positions relatives non conservées. **Jamais testé avec un 3MF de slicer.** |
| SVG | ✅ | |
| Visualiser, dimensionner, déplacer, pivoter, dupliquer, ajouter texte/formes, combiner, réexporter | ✅ | |
| Découper, percer un maillage importé | ❌ / 🔶 | Percer = soustraction (non validée). |
| Explication « un STL est un maillage » | ✅ | |

## 15. Profils d'imprimantes
Neptune 4 Pro 225×225×265 par défaut ✅ · plateau, hauteur, buse, couche, matériau, jeu d'assemblage, marge modifiables ✅ · plusieurs imprimantes, changement à tout moment ✅ · plateau virtuel adapté ✅.

## 16. Vérification avant impression
| Contrôle | État | Nature |
|---|---|---|
| Dépassement du volume, sous le plateau | ✅ | Constat (mesure) |
| Maillage ouvert, arêtes non manifold, faces dégénérées, normales incohérentes | ✅ | Constat |
| Objets flottants | 🟡 | **Estimation** (boîtes englobantes) |
| Parois fines | 🟡 | **Estimation** (rayons échantillonnés) |
| Surplombs / supports | 🟡 | **Estimation** ; pas de génération de supports |
| Intersections / coques qui se chevauchent | ✅ | Signalées, non corrigées |
| Problèmes d'assemblage | 🟡 | Jeu comparé à la tolérance du profil, estimation |
| Trois catégories de résultat, explications, corrections jamais silencieuses | ✅ | Corrections proposées : supprimer le doublon, ramener sur le plateau, inverser les normales |
| Avertissement « ne garantit pas l'impression » | ✅ | |
| Modèles > 300 000 triangles | 🟡 | Analyses ignorées **listées explicitement** (« Analyses NON réalisées »). |

## 17. Exportation
STL binaire ✅ · STL ASCII ✅ · OBJ ✅ · 3MF ✅ (structure vérifiée par nos tests) · projet complet / sélection / plusieurs objets ✅ · pièces séparées 🟡 (OBJ/3MF : un objet par forme ; STL : un seul fichier, une pièce à la fois par sélection) · transformations appliquées ✅ · millimètres ✅ · **utilisables dans OrcaSlicer, Cura, PrusaSlicer, Elegoo Cura : 🔶 non vérifié** (procédure : `docs/TEST_SLICER_NEPTUNE4PRO.md`).

## 18. Sauvegarde des projets
Sauvegarde automatique (1,2 s après modification, et à la fermeture) ✅ · manuelle ✅ · duplication ✅ · renommage ✅ · suppression avec confirmation + corbeille (purge après délai) ✅ · favoris ✅ · dossiers ✅ · recherche ✅ · miniatures ✅ · dates ✅ · IndexedDB ✅ · format propre (formes, dimensions, transformations, paramètres, recettes, maillages importés partagés, couleurs, projet guidé) ✅ · **groupes** ❌ (pas de groupes) · projet modifiable après réouverture ✅ (testé E2E et unitaire).

## 19. Sauvegarde externe et synchronisation
Export / import d'un projet ✅ · sauvegarde générale + restauration non destructive ✅ · préférences et progression pédagogique (dans les préférences, incluses dans la sauvegarde) ✅ · architecture de stockage abstraite (`StorageBackend`) prête pour une synchronisation 🟡 · **synchronisation Google Drive, OAuth, gestion des conflits : ❌ non développées** · mises à jour sans perte de projets ✅ (le service worker ne touche que les caches de l'application ; schéma IndexedDB sans suppression ; testé unitairement, la mise à jour réelle d'un site déployé ne l'a pas été).

## 20. Historique et sécurité
Annuler / rétablir ✅ · liste de l'historique avec retour à une étape ✅ · récupération après fermeture accidentelle (autosave) ✅ · confirmation avant suppression définitive ✅ · **historique conservé uniquement pendant la session** 🟡 · restauration d'une version précédente enregistrée ❌ · sauvegarde avant opération importante 🟡 (autosave continue, pas d'instantané dédié) · opérations non destructives 🟡 (booléens réversibles, modèles guidés régénérables ; le reste est direct).

## 21. Bibliothèque personnelle — ❌ non développée.
## 22. Progression et motivation
Tutoriels terminés ✅ · nombre de projets ✅ · parcours disponibles ✅ · compétences acquises / à découvrir ❌ · temps passé ❌ · défis ❌.

## 23. Performances et architecture
Architecture modulaire React + TypeScript (esbuild, pas Vite) ✅ · noyau pur testable ✅ · Web Worker pour import et vérification, avec annulation réelle (le worker est terminé) 🟡 (mécanisme en place, **non chronométré sur de gros fichiers**) · maillages partagés ✅ · pas de mesure de performance sur appareil mobile réel ❌.

## 24-27. Phases, critères de validation, continuité, instructions finales
Fichiers de suivi tenus à jour (README, ROADMAP, PROGRESS, CHANGELOG, ARCHITECTURE, TESTS, KNOWN_ISSUES, MANIFOLD) ✅ · archive complète à chaque étape ✅ · aucune fonction factice (les cartes non développées sont grisées et le disent) ✅ · **critères de validation du § 25 : voir synthèse (🟡)**.
