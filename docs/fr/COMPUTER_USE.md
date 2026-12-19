<p align="center">
  <a href="../COMPUTER_USE.md">简体中文</a> · <a href="../en/COMPUTER_USE.md">English</a> · <a href="../zh-TW/COMPUTER_USE.md">繁體中文</a> · <a href="../ja/COMPUTER_USE.md">日本語</a> · <a href="../ko/COMPUTER_USE.md">한국어</a> · <a href="../es/COMPUTER_USE.md">Español</a> · <strong>Français</strong> · <a href="../de/COMPUTER_USE.md">Deutsch</a>
</p>

# Contrôle de l'ordinateur (Computer Use)

Fournit à **l'Agent natif Antigravity** des outils de pilotage du bureau grâce au pilote maintenu [Cua Driver](https://github.com/trycua/cua/tree/main/libs/cua-driver). L'Agent utilise directement le modèle déjà sélectionné dans Antigravity ; le pilote ne requiert aucune clé API supplémentaire. La page Gemini embarquée continue de s'exécuter dans sa session web isolée et ne reçoit pas l'accès à ces outils bureau.

## Démarrage rapide

1. Ouvrez **Réglages → Contrôle de l'ordinateur (Settings → Computer use)**, qui dispose de sa propre page dans le menu des réglages. La barre de navigation des réglages inclut des icônes et un groupe « Projets » repliable qui reprend l'apparence configurée de chaque projet.
2. Activez l'interrupteur **Contrôle de l'ordinateur** en haut de la page. La portée enregistrée précédemment est réutilisée ; lors d'une première configuration, **Bureau complet** est sélectionné par défaut. Une fois activé, pour limiter l'accès à une liste blanche, passez à **Applications sélectionnées** puis cliquez sur **Appliquer les changements d'accès**.
3. Une fenêtre de progression centrée affiche l'étape en cours, les indicateurs d'état, l'avancement de chaque contrôle et la taille réelle téléchargée (en Mo). Cliquez sur **Continuer en arrière-plan** ou appuyez sur `Esc` pour masquer la fenêtre tout en poursuivant la configuration ; cliquez sur **Annuler la configuration** pour interrompre et annuler l'opération. L'assistant télécharge automatiquement le pilote validé, vérifie son empreinte SHA-256, installe l'extension GNOME si nécessaire, écrit la configuration MCP et le fichier de Skill propres au plugin, vérifie la poignée de main du protocole et demande à Antigravity de rafraîchir uniquement ce serveur.
4. Accordez les autorisations demandées par votre système d'exploitation :
   - **macOS** : dans **Réglages Système → Confidentialité et sécurité**, autorisez Antigravity dans **Accessibilité** et **Enregistrement de l'écran et de l'audio du système**. La carte **Autorisations système macOS** de la page fournit un bouton direct **Ouvrir les Réglages Système** ; après autorisation, cliquez sur **Actualiser l'état** ou **Tester la capture d'écran** dans **Détails de connexion**.
   - **Linux (GNOME/Wayland)** : l'extension de bureau nécessite de **fermer puis rouvrir votre session Linux une fois** pour être chargée. Enregistrez votre travail, déconnectez-vous via le menu système puis reconnectez-vous, rouvrez Antigravity et cliquez sur **Actualiser l'état** dans **Détails de connexion**. Verrouiller l'écran, fermer l'application ou se déconnecter du compte Google ne suffit pas à charger l'extension. L'assistant ne ferme jamais votre session ni vos applications automatiquement.
5. Ouvrez une nouvelle **conversation Antigravity** et décrivez le résultat attendu (les conversations existantes peuvent conserver l'ancienne liste d'outils).

Exemple de test : « Ouvre la calculatrice, calcule 6 × 7 et confirme le résultat affiché à l'écran. » L'Agent doit effectivement **voir 42** dans l'application et non se contenter d'indiquer que les appels d'outils ont réussi.

La section **Détails de connexion** est repliée par défaut et affiche l'état global à droite de son titre. Une fois dépliée, elle donne accès à la vérification de mise à jour du pilote, aux diagnostics ligne par ligne et au bouton de désinstallation. Chaque ligne affiche une coche verte (validé) ou un point orange (en attente) couvrant l'installation du pilote, l'enregistrement MCP, le Skill de l'Agent, la poignée de main MCP, la détection native du serveur par Antigravity et l'état de l'extension bureau. En mode **Bureau complet**, une vérification de capture d'écran s'exécute automatiquement une fois dès que l'accès système est prêt ; en cas d'échec, elle reste en attente sans nouvelle tentative en arrière-plan, et vous pouvez relancer manuellement via **Tester la capture d'écran**. Le plugin supprime immédiatement la capture après vérification, ne rapporte que le résultat du test et ne simule aucune entrée clavier ou souris. Le mode **Applications sélectionnées** ne déclenche pas de capture globale du bureau, et une simple poignée de main MCP ne suffit jamais à marquer la capture comme réussie.

Si une mise à jour en amont d'Antigravity empêche l'actualisation automatique du serveur MCP, actualisez manuellement depuis **Personnalisation → Installés → Serveurs MCP** (ou la page équivalente dans les réglages), ou redémarrez Antigravity quand cela vous convient.

Sous Linux, si le service d'arrière-plan démarre avant la session graphique, il ne récupère depuis la session `systemd` utilisateur que les variables d'affichage strictement nécessaires afin que le pilote identifie correctement Wayland/X11 et l'extension GNOME. Une session non identifiée reste en attente et un test manuel de capture remonte une erreur de détection plutôt que de se limiter silencieusement au protocole MCP.

## Vérifier les mises à jour de Cua Driver

Cliquez sur l'icône d'actualisation à côté de la version du pilote dans **Détails de connexion** pour consulter la version amont. L'icône tourne pendant la requête, puis une boîte de dialogue affiche la version validée installée, la dernière version amont, les notes de version ou une erreur réseau. La vérification lit les GitHub Releases officielles de `trycua/cua` en ne retenant que les tags numériques standard `cua-driver-rs-vX.Y.Z` (excluant les autres composants, brouillons, builds nightly et préversions à suffixe) ; si une version numérique est marquée `prerelease` sur GitHub, la fenêtre l'indique explicitement. Les résultats réussis sont mis en cache pendant 1 minute.

Cette vérification n'installe ni n'exécute jamais automatiquement une nouvelle version. Le flux de configuration n'installe que la version auditée épinglée par SHA-256 ; la prise en charge d'une version plus récente arrive avec une mise à jour du plugin.

## Choix de la portée d'accès

| Mode | Capacités d'accès |
| --- | --- |
| **Bureau complet** | Découverte des applications et fenêtres, captures du bureau et des fenêtres, déplacements/clics/glissements souris, saisie clavier et lancement d'applications. Le pilote tourne en mode standard (`standard`), conservant les protections de cibles sensibles et les vérifications d'autorisation. |
| **Applications sélectionnées** | Limite l'accès aux chemins d'exécutables figurant en liste blanche ainsi qu'à leurs fenêtres et à leur lancement. Utilise le mode `bounded` du pilote et un manifeste de capacités (`capability manifest`), excluant l'énumération globale des applications et les captures plein écran. La page propose un sélecteur d'applications détectées ainsi que la saisie manuelle d'un chemin absolu. |

Après avoir changé de portée, cliquez sur **Appliquer les changements d'accès** pour valider. L'ancienne connexion est révoquée avant le redémarrage avec la nouvelle portée. Choisir **Bureau complet** ne contourne pas les validations : les règles natives d'approbation d'Antigravity restent actives.

Quel que soit le mode, le pont n'expose qu'un jeu audité d'outils GUI (avec le pilote `0.77.0` : 17 outils en « Bureau complet », 14 outils en « Applications sélectionnées ») et exclut explicitement l'exécution shell directe, les scripts arbitraires, les outils système de fichiers, l'arrêt de processus et l'attachement de profils navigateur. Néanmoins, piloter une application par son interface graphique peut modifier des fichiers, des comptes ou des sessions ouvertes, et les éléments visibles à l'écran peuvent être transmis au modèle actif d'Antigravity. Ces limites ne portent que sur ce pilote et n'affectent ni les outils terminal propres d'Antigravity ni les autres processus du système.

## Activation, désactivation et transitions d'état

L'interrupteur supérieur reflète directement l'état réel de la connexion. Le passer sur **OFF** révoque l'accès bureau et déconnecte l'Agent natif tout en conservant le pilote installé et la portée configurée ; le passer sur **ON** reconfigure ou reconnecte selon les réglages enregistrés (**Bureau complet** par défaut la première fois) en réutilisant le pilote audité déjà présent. Si vous modifiez la portée alors que la fonction est active, cliquez sur **Appliquer les changements d'accès** pour enregistrer.

Cet interrupteur sert de commande unique : il permet même d'annuler une configuration passée en arrière-plan. Le bouton **Annuler la configuration** figure aussi dans la fenêtre de progression. Le bouton rouge **Supprimer le contrôle de l'ordinateur** retire les composants gérés après une double confirmation.

Lorsque la portée et la liste d'applications affichées correspondent déjà à la configuration enregistrée, le bouton **Appliquer les changements d'accès** reste grisé et ne s'active qu'après un changement réel (réordonner la liste ou saisir un doublon ne compte pas comme un changement).

À l'état désactivé, la page ne conserve que l'interrupteur principal et un court résumé, en masquant la portée, les diagnostics, la vérification de version, la désinstallation et l'exemple ; la réactivation rétablit l'interface complète et les réglages mémorisés. En cas d'échec d'activation, le message d'erreur reste visible et n'échoue jamais silencieusement.

Même lorsque l'option système « Réduire les animations » est activée, l'indicateur de chargement rotatif reste animé afin de signaler qu'une opération d'arrière-plan est en cours ; toutes les autres préférences d'animation système sont respectées.

## Déconnexion et annulation

Couper l'interrupteur interrompt la configuration en cours, révoque le bail et supprime uniquement l'entrée MCP propre au plugin sans toucher aux autres serveurs MCP. Le processus pont vérifie l'état de révocation toutes les 300 ms, tente un arrêt propre puis force la fermeture si nécessaire (une action déjà transmise ne peut pas être annulée). Le pilote, la portée configurée et le Skill du plugin restent enregistrés pour faciliter une reconnexion ultérieure.

Les scripts de désactivation de chaque plateforme (`./macos/disable.sh`, `./linux/disable.sh`, etc.) déconnectent également le contrôle de l'ordinateur. En mode **Applications sélectionnées**, une session de capacités expire après 8 heures (ou 30 minutes d'inactivité) et une reconnexion crée une nouvelle session ; le mode **Bureau complet** suit le cycle de vie standard du pilote.

## Désinstallation et réinstallation

Ouvrez **Réglages → Contrôle de l'ordinateur → Détails de connexion → Supprimer le contrôle de l'ordinateur** (bouton rouge) puis confirmez ; cliquer sur Annuler ou appuyer sur `Esc` laisse tout en l'état. La suppression révoque la connexion, retire uniquement l'entrée MCP du plugin, supprime le pilote géré, son état de configuration ainsi que le Skill généré s'il n'a pas été modifié. Rouvrir ensuite l'interrupteur supérieur relance le téléchargement et la configuration.

Les autres serveurs MCP, vos conversations, les données Antigravity/Gemini, toute autre installation Cua sur la machine ainsi que l'extension partagée **WinRects GNOME** sous Linux restent intacts. Si vous avez édité manuellement le fichier Skill, il est conservé et le système vous invite à le renommer ou le supprimer vous-même. Si le dossier du pilote n'est pas reconnu ou que le reçu d'installation manque ou est invalide, le nettoyage s'arrête afin d'éviter toute suppression accidentelle de fichiers inconnus.

## macOS

L'assistant télécharge et vérifie automatiquement l'archive binaire universelle officielle macOS (Apple Silicon `arm64` et Intel `x64`) `cua-driver-rs-0.77.0-darwin-universal-binary.tar.gz` et lance le pont MCP en mode direct (`cua-driver mcp --direct`), sans nécessiter `CuaDriver.app` ni extension bureau.

Avant la première utilisation, accordez ces deux autorisations à Antigravity dans **Réglages Système → Confidentialité et sécurité** :

- **Accessibilité (Accessibility)** : permet à Antigravity de cliquer, saisir du texte et interagir avec les fenêtres du bureau.
- **Enregistrement de l'écran et de l'audio du système (Screen Recording)** : permet à Antigravity de capturer l'écran et les fenêtres.

Sur macOS, la page **Réglages → Contrôle de l'ordinateur** intègre une section **Autorisations système macOS** avec le bouton **Ouvrir les Réglages Système** pointant directement sur le bon panneau. Après autorisation, cliquez sur **Actualiser l'état** ou **Tester la capture d'écran** dans **Détails de connexion** pour confirmer que les 7 contrôles sont au vert.

## Linux

L'assistant installe le paquet officiel x86-64 ou ARM64 ; une session graphique active et AT-SPI sont requis (sur certaines distributions, installez `at-spi2-core` et `libxi6`). Aucun appel à `sudo`, aucune modification de `PATH` et aucune installation des paquets obsolètes `cua-agent` ou modèles de vision ne sont effectués.

GNOME/Mutter Wayland utilise l'extension Shell intégrée WinRects et peut demander une autorisation Portal système ; l'installateur conserve toute version plus récente de l'extension partagée ainsi que vos autres extensions actives. Tant que GNOME n'a pas chargé l'extension, la page affiche un bandeau compact détaillant la déconnexion/reconnexion requise. La prise en charge varie selon le compositeur (X11, GNOME, KDE, etc.) ; voir la [documentation amont de prise en charge des plateformes](https://cua.ai/docs/cua-driver/concepts/platform-support).

Remarque : une poignée de main MCP réussie confirme uniquement le protocole et la liste d'outils, **elle ne garantit pas** que le système d'exploitation autorise la capture d'écran ou l'injection d'entrées ; l'interface sépare donc clairement ces deux statuts.

## Windows (expérimental)

L'assistant utilise l'archive ZIP officielle Windows x64 et le runtime embarqué d'Antigravity : ni Node.js, ni Python, ni privilèges administrateur, ni tâches planifiées ne sont requis. L'archive contient les composants auxiliaires UI Automation. Démarrez depuis **Antigravity (customized)** dans une session bureau interactive en gardant la fenêtre cible visible ; les applications lancées en administrateur peuvent rejeter les entrées d'un processus standard.

Sous Windows, les adaptateurs, la configuration, la structure de l'archive et la syntaxe PowerShell sont couverts par les tests automatisés ; la validation complète sur tâches GUI réelles reste ouverte aux retours de la communauté.

## Installation, confidentialité et compatibilité

- **Version de pilote auditée** : **0.77.0**, vérifiée strictement par empreinte SHA-256 sur les archives officielles. Si le contrôle de l'ordinateur et les mises à jour automatiques du plugin sont tous deux activés et qu'un ancien pilote géré est détecté, l'assistant d'arrière-plan le met à niveau au démarrage vers la version auditée courante tout en préservant votre portée d'accès.
- **Aucun script d'installation distant** : le pilote est une dépendance amont indépendante sous licence MIT et n'est pas relicencié sous la licence 0BSD de ce plugin. Ce dépôt ne redistribue ni binaire du pilote ni configuration privée. L'épinglage SHA-256 vérifie l'intégrité du fichier mais ne remplace pas une vérification de signature Sigstore.
- **Télémétrie désactivée** : tous les appels au pilote lancés par le plugin forcent `CUA_DRIVER_RS_TELEMETRY_ENABLED=0` et `CUA_TELEMETRY_ENABLED=0` sans affecter d'éventuelles autres installations Cua sur le système.
- **Stockage local** : les fichiers sont placés dans le sous-dossier `computer-use/` du répertoire de configuration du plugin (sur macOS : `~/Library/Application Support/antigravity-plugin/computer-use/`), contenant `state.json`, `capabilities.json` et `driver-0.77.0/`. Ils peuvent contenir des chemins d'applications locaux : ne les versionnez pas et ne les partagez pas.
- **Fusion MCP et Skill** : l'assistant fusionne proprement `~/.gemini/config/mcp_config.json` et installe le Skill dans `~/.gemini/config/skills/antigravity-plugin-computer-use/`. Les entrées MCP tierces et les Skills édités manuellement sont préservés ; la configuration s'interrompt automatiquement en cas de JSON invalide, de lien symbolique, de conflit de nom ou de modification concurrente.
- **Actualisation native de l'état MCP** : utilise une interface d'état native restreinte d'Antigravity pour n'actualiser que le serveur de ce plugin, avec détection compatible ou repli sur actualisation manuelle si la structure Redux native évolue.

## Périmètre de validation

- **macOS** : validé sur Mac Apple Silicon sur l'ensemble des 7 contrôles : page dédiée, raccourcis d'autorisations macOS, téléchargement et vérification du pilote universel, poignée de main MCP `--direct`, détection native du serveur MCP par Antigravity, test de capture d'écran, désactivation, désinstallation et réinstallation.
- **Linux** : validé sur la page de réglages, les groupes repliables, les modes bureau complet et liste blanche, la découverte native des outils, la poignée de main, la désactivation, la désinstallation/réinstallation et les tâches bureau GNOME/Wayland.
- **Windows** : toujours au stade expérimental.

## Liens de référence

- [Documentation MCP de Google Antigravity](https://antigravity.google/docs/mcp)
- [Guide Cua avec Antigravity / Gemini](https://cua.ai/docs/cua-driver/guides/gemini)
- [Modèle d'autorisations Cua](https://cua.ai/docs/cua-driver/guides/permissions)
- [Page de publication Cua Driver 0.77.0](https://github.com/trycua/cua/releases/tag/cua-driver-rs-v0.77.0)
