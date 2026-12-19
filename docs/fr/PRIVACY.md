<p align="center">
  <a href="../PRIVACY.md">简体中文</a> · <a href="../en/PRIVACY.md">English</a> · <a href="../zh-TW/PRIVACY.md">繁體中文</a> · <a href="../ja/PRIVACY.md">日本語</a> · <a href="../ko/PRIVACY.md">한국어</a> · <a href="../es/PRIVACY.md">Español</a> · <strong>Français</strong> · <a href="../de/PRIVACY.md">Deutsch</a>
</p>

# Confidentialité et frontières des données

Ce dépôt contient uniquement le code d'intégration du plugin, des jeux de tests génériques et des captures d'écran de démonstration. Il ne contient aucun identifiant Google/Microsoft, cookie, historique de conversation, chemin de projet local ni configuration privée.

Les journaux de diagnostic locaux, les artéfacts de build temporaires et les réglages personnels sont exclus par `.gitignore`. Les scripts d'installation par plateforme ne copient que les fichiers gérés listés explicitement dans `common/distribution.json` et ne copient jamais l'intégralité du dépôt.

## Contrôle de l'ordinateur optionnel (Computer use)

L'intégration optionnelle de Cua Driver n'enregistre localement que la portée d'accès, les chemins d'exécutables sélectionnés, le manifeste de capacités et l'entrée MCP dédiée ; la désactivation retire l'entrée MCP tout en conservant vos préférences locales. Aucun de ces fichiers n'est transmis ni publié.

- Le mode **Bureau complet** fonctionne avec les droits `standard` du pilote : le contenu d'écran, les informations de fenêtres et les captures réalisées pendant une tâche sont renvoyés au modèle Antigravity actif. Veillez à ne pas laisser d'informations sensibles visibles à l'écran.
- Le mode **Applications sélectionnées** fonctionne en mode `bounded` avec application stricte de la liste blanche.
- Le plugin désactive de force la télémétrie du pilote (`CUA_DRIVER_RS_TELEMETRY_ENABLED=0`, `CUA_TELEMETRY_ENABLED=0`), n'ajoute aucune règle globale d'approbation automatique, et son filtre d'outils exclut le shell direct, les outils système de fichiers et l'attachement de profils navigateur.
- Le **test de capture d'écran** réalise une capture unique dans le processus pilote local, la détruit immédiatement en mémoire et ne renvoie qu'un état réussi ou en attente : l'image n'est jamais envoyée au modèle ni enregistrée sur disque.
- La **vérification des mises à jour de Cua Driver** interroge uniquement l'API publique GitHub Releases de `trycua/cua` sans transmettre d'identifiants, de captures ni de chemins locaux.

## Connexion au navigateur externe (External browser)

Le navigateur externe s'appuie sur le paquet officiel `chrome-devtools-mcp` pour se connecter au navigateur choisi dans les réglages. Si la version embarquée est plus ancienne, le plugin télécharge depuis npm une version épinglée vérifiée par SHA-512 et l'extrait en privé dans son répertoire de configuration, sans extension de navigateur. Le plugin lit uniquement le fichier de découverte `DevToolsActivePort` du navigateur cible et se connecte en boucle locale : il ne copie jamais vos cookies, mots de passe, historique ni profils, et désactive par défaut les statistiques d'utilisation, les vérifications de mise à jour et les requêtes CrUX du composant officiel. L'autorisation reste contrôlée par l'interrupteur de débogage distant du navigateur ; la désactivation ou le changement de navigateur arrête immédiatement l'ancien processus et retire l'entrée MCP dédiée. La page Gemini embarquée n'a pas accès à ces outils.

## Mises à jour, langue d'interface et traduction du raisonnement

- **Mises à jour du plugin** : les vérifications automatiques et manuelles n'accèdent qu'à l'API publique GitHub Releases de ce dépôt (`L245T/antigravity-plugin`) et au CDN des archives publiées, avec un User-Agent générique et sans aucune donnée de conversation, de compte, de projet ou de contrôle de l'ordinateur.
- **Interface en 8 langues et langue de planification** : la préférence de langue reste stockée uniquement dans la configuration locale. La traduction de l'interface native s'effectue entièrement dans la couche de rendu locale et se rétablit en anglais en un clic. Ce n'est que lorsque vous activez **Synchroniser la langue de planification de l'Agent** (avec une interface non anglaise) que le plugin insère un bloc d'instruction délimité par commentaires dans `~/.gemini/GEMINI.md`, retiré automatiquement à la désactivation ou au retour à l'anglais sans modifier vos autres règles.
- **Traduction par paragraphe du raisonnement (optionnel)** : uniquement lorsque l'option est active et que vous dépliez manuellement un bloc de réflexion, le service de traduction du processus principal envoie le texte des paragraphes via une file limitée en débit vers l'interface publique de Google Translate, sans identifiants, cookies, contexte de code ni métadonnées de session, et sans consommer de quota Gemini ; les traductions restent uniquement dans un cache LRU en mémoire.

## Compagnon de bureau, bibliothèque, préférences modèles et journaux

- **Compagnon de bureau natif** : le processus autonome reçoit uniquement des états synthétiques sur son entrée/sortie standard locale (repos / réflexion / débit / nombre de satellites / bulle d'état) et n'accède jamais au réseau, aux fichiers métier ni aux identifiants. Le téléchargement de l'archive signée et vérifiée par SHA-256 depuis les GitHub Releases de ce dépôt n'a lieu que sur action explicite de votre part ou confirmation de l'invite initiale.
- **Bibliothèque** : analyse locale en lecture seule à la demande du répertoire d'artefacts, des pièces jointes `.user_uploaded` et des références bornées dans les transcriptions, sans copie de fichiers ni envoi vers des services de conversion en ligne ; seuls les favoris et les chemins ajoutés manuellement sont sauvegardés localement dans `library.json`.
- **Préférences de modèles** : le niveau de raisonnement mémorisé par modèle est stocké localement dans `models.json`.
- **Journaux d'arrière-plan** : les journaux du démon consignent uniquement des codes d'événements bornés et des codes d'erreur système standard, jamais de textes d'exceptions bruts, de traces de pile, de chemins locaux, d'URL ni de contenus de documents ou de requêtes.
- **Liens externes Gemini** : les liens externes s'ouvrent dans le navigateur système par défaut sans transférer les cookies ou la session de la WebView embarquée et sans journaliser les URL.
