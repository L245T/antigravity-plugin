<p align="center">
  <a href="../LIBRARY.md">简体中文</a> · <a href="../en/LIBRARY.md">English</a> · <a href="../zh-TW/LIBRARY.md">繁體中文</a> · <a href="../ja/LIBRARY.md">日本語</a> · <a href="../ko/LIBRARY.md">한국어</a> · <a href="../es/LIBRARY.md">Español</a> · <strong>Français</strong> · <a href="../de/LIBRARY.md">Deutsch</a>
</p>

# Bibliothèque hors ligne (Library)

Ouvrez **Bibliothèque (Library)** dans la barre latérale, sous **Automatisations (Automations)**. La vue par défaut est **Générés (Generated)** ; **Envoyés (Uploaded)** regroupe les pièces jointes de conversations et les fichiers ajoutés manuellement ; **Tous (All)** combine les deux. La recherche, le filtre par type de fichier et les **Favoris (Favorites)** s'appliquent indépendamment dans chaque vue, avec tri par date, nom ou taille. Chaque carte indique sa provenance et les chemins en doublon n'apparaissent qu'une seule fois. Cliquer sur **Ajouter des fichiers (Add files)** référence directement des fichiers locaux pris en charge sans les copier ; **Retirer de la bibliothèque (Remove from Library)** supprime uniquement l'entrée d'index et ne supprime jamais le fichier d'origine.

## Périmètre d'indexation

La bibliothèque inspecte uniquement les fichiers enregistrés dans le répertoire local d'artefacts de conversations d'Antigravity ainsi que les fichiers de sortie pris en charge référencés dans les transcriptions de l'assistant par des outils d'écriture ou des liens de fichiers. Elle ne parcourt jamais votre dossier personnel, vos profils navigateur ni l'arborescence complète de vos projets. Les pièces jointes locales prises en charge situées dans les dossiers `.user_uploaded` de chaque conversation apparaissent dans la vue **Envoyés**. Les métadonnées cachées, journaux internes, dossiers temporaires et liens symboliques sont exclus. Les pièces jointes stockées uniquement à distance, supprimées localement ou situées hors du dossier officiel peuvent être ajoutées manuellement via **Ajouter des fichiers**.

Cliquez sur **Actualiser la bibliothèque (Refresh Library)** pour analyser les fichiers nouveaux ou modifiés. Afin de maîtriser l'empreinte ressources, des plafonds s'appliquent aux très longues transcriptions et aux parcours de dossiers ; si l'analyse est partielle, l'interface le signale et propose l'ajout manuel.

Pour masquer la bibliothèque, désactivez **Réglages → Apparence → Bibliothèque → Activer la bibliothèque** : l'entrée disparaît de la barre latérale, l'aperçu se ferme et l'indexation s'arrête, tout en conservant vos favoris et vos chemins ajoutés manuellement sans supprimer aucun fichier.

## Capacités d'aperçu local

Les cartes chargent leur aperçu à la demande lorsqu'elles entrent dans la zone visible : génération de vignettes pour les images matricielles (y compris au-delà de 512 Ko), la première page des PDF et les modèles 3D autonomes ; extrait de contenu pour les documents et pages HTML. Les vignettes HTML n'exécutent jamais de scripts et ne chargent jamais de ressources distantes. Les fichiers non pris en charge ou trop volumineux conservent leur icône de type. Le système repose sur un moteur de rendu unique en bac à sable et un cache mémoire borné : le moteur est libéré dès que la bibliothèque est fermée ou désactivée, et aucune vignette n'est jamais écrite sur disque.

| Format | Aperçu intégré |
| --- | --- |
| DOCX | Rendu paginé en lecture seule avec mise en forme courante, images et tableaux (certaines fonctions Word avancées peuvent différer) |
| XLSX | Onglets de feuilles et valeurs enregistrées, jusqu'à 1 000 lignes × 100 colonnes par feuille (sans recalcul de formules ni graphiques) |
| PPTX | Texte des diapositives et images intégrées (sans reproduction au pixel près ni lecteur d'animations) |
| Markdown, texte brut, TeX | Rendu Markdown mis en forme ou affichage du code source (sans compilation TeX) |
| Images, audio et vidéo | Lecture et affichage locaux via les codecs intégrés de Chromium |
| PDF | Rendu hors ligne via PDF.js avec navigation par page et sélection de texte |
| GLB, glTF autonome, STL, OBJ, PLY | Rotation, zoom et déplacement 3D interactifs (sans textures externes, tampons externes ni extensions de compression) |
| HTML | Aperçu interactif en bac à sable isolé ; les ressources externes sont bloquées par défaut et un clic sur **Autoriser les ressources en ligne** n'autorise HTTPS que pour l'aperçu en cours |
| ODT, ODS, ODP, RTF | Listés et localisables dans le gestionnaire de fichiers pour ouverture avec l'application bureau par défaut |

Les fichiers dépassant 25 Mio restent listés mais ne sont pas chargés dans la visionneuse intégrée. Le bouton **Afficher dans le dossier (Show in folder)** localise le fichier original ; lorsque la source est traçable, les fichiers générés proposent aussi **Ouvrir la conversation (Open conversation)**.

Pour les fichiers PDF, Markdown, audio et vidéo, si la conversation source contient déjà un lien vers le fichier, **Ouvrir dans Antigravity (Open in Antigravity)** délègue directement l'ouverture au panneau latéral natif.

Dans les aperçus de documents pris en charge, sélectionner du texte puis cliquer sur **Discuter de la sélection (Discuss selection)** insère le chemin du fichier et l'extrait sélectionné dans le brouillon du champ de saisie natif, en préservant le brouillon existant et sans envoi automatique.

## Traitement strictement local

Tous les moteurs d'aperçu sont embarqués hors ligne avec le plugin et chargés à la demande ; aucun document n'est jamais envoyé vers un service de conversion en ligne. La visionneuse s'exécute dans une iframe en bac à sable à origine opaque (`opaque origin`), sans accès à Node.js, aux API natives de l'application ni aux outils de l'Agent. L'aperçu HTML ne laisse passer les requêtes HTTPS qu'après un clic explicite sur **Autoriser les ressources en ligne**, et cette autorisation est révoquée automatiquement à la fermeture de l'aperçu.

Seuls les favoris et les chemins ajoutés manuellement sont enregistrés dans le fichier privé `library.json` du plugin ; l'index des dossiers et les références issues des transcriptions restent uniquement en mémoire. Le mode de la barre latérale et l'interrupteur de la bibliothèque sont enregistrés dans `workspace.json`. Les conversations officielles et vos documents originaux restent strictement en lecture seule.
