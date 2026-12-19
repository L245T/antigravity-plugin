<p align="center">
  <a href="../CONFIGURATION.md">简体中文</a> · <a href="../en/CONFIGURATION.md">English</a> · <a href="../zh-TW/CONFIGURATION.md">繁體中文</a> · <a href="../ja/CONFIGURATION.md">日本語</a> · <a href="../ko/CONFIGURATION.md">한국어</a> · <a href="../es/CONFIGURATION.md">Español</a> · <strong>Français</strong> · <a href="../de/CONFIGURATION.md">Deutsch</a>
</p>

# Référence de configuration et d'utilisation

Pour l'installation, consultez le [README principal](../../README.fr.md), le [guide macOS](../../macos/README.fr.md), le [guide Windows](../../windows/README.fr.md) et le [guide Linux](../../linux/README.fr.md).

## Détail des pages de réglages

### Apparence (Settings → Appearance)

- **Icône d'application** : fixe sur Antigravity, fixe sur Gemini ou **Dynamique** — l'icône de la barre des tâches / du Dock et celle de la zone de notification suivent automatiquement la vue active.
- **Langue** :
  - **Langue d'interface** : menu déroulant proposant le suivi du système et 8 langues (`English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`). La traduction s'effectue côté rendu et s'efface automatiquement si l'application officielle fournit son propre i18n ; revenir à l'anglais ou désactiver le plugin restaure l'état initial immédiatement.
  - **Synchroniser la langue de planification de l'Agent** : activé par défaut. Maintient un bloc délimité par commentaires dans `~/.gemini/GEMINI.md` afin que les plans, résumés d'état et synthèses de l'Agent suivent la langue d'interface choisie, sans surcoût au premier appel d'outil ; le bloc est supprimé proprement à la désactivation ou au retour à l'anglais, sans toucher à vos propres règles.
  - **Traduction automatique à l'ouverture de la réflexion** : activée par défaut hors interface anglaise. Traduit chaque paragraphe d'un bloc de réflexion déplié via Google Translate ; le processus principal gère la file concurrente, la fusion des segments et le backoff 429/403 sans consommer de quota Gemini. Les paragraphes traduits utilisent un cache LRU dédié pour éviter tout scintillement, et un bouton sur chaque bloc permet de revoir le texte original.
  - **Synchroniser automatiquement le titre des nouvelles conversations** : désactivé par défaut pour ne pas ralentir le premier tour. Lorsqu'il est activé, synchronise le titre anglais par défaut vers la langue active uniquement sur les nouvelles conversations multi-étapes.
- **Carte d'utilisation locale sur l'accueil** : activée par défaut. Affiche au centre de la page d'accueil 6 indicateurs locaux, une carte d'activité et une conversion en volume de mots (masquée automatiquement sous 550 px de hauteur pour préserver la zone de saisie). Cliquer sur **Voir l'utilisation** dans la barre latérale ouvre le tableau de bord complet sur 53 semaines, dont la chronologie de santé des modèles suit automatiquement les nouveaux modèles disponibles.
- **Prendre en charge l'indicateur de contexte natif** : placé sous l'option native **Apparence → Paramètres avancés → Disposition des conversations** (activé par défaut). Lit directement les données de contexte natives et ajuste la limite selon le modèle et le niveau de réflexion ; la désactivation rend immédiatement la place au contrôle officiel.
- **Barre latérale** : étendue, compacte (icônes de navigation et de projets uniquement) ou dépliée au survol.
- **Bibliothèque** : affiche ou masque l'entrée « Bibliothèque » dans la barre latérale tout en conservant les favoris et les chemins ajoutés manuellement.

### Plugin (Settings → Plugin)

<p align="center">
  <img src="../images/settings-plugin.png" width="760" alt="Page Réglages → Plugin" />
</p>

- **Mises à jour du plugin** : contrôle la vérification et l'installation automatiques, la vérification manuelle, le **Rechargement à chaud en un clic** (qui préserve la fenêtre et l'état Gemini) ainsi que l'interrupteur général **Activer le plugin**.
- **Intégration Gemini (expérimental)** : cette carte signale le caractère expérimental et les ajustements potentiels liés aux évolutions de l'interface web Gemini :
  - **Activer l'intégration Gemini** : ajoute **Conversations Gemini** et **Gemini Agent** (détecté automatiquement selon les droits du compte) dans la barre latérale gauche.
  - **Préchauffage de Gemini en arrière-plan** : activé par défaut ; précharge la page embarquée après le démarrage pour réduire le délai à la première ouverture.
  - **Conversations Gemini dans la barre latérale** : mode dynamique illimité par défaut, ou limité aux 5/10/20/30 plus récentes, ou désactivé. Met en cache localement (droits `0o600`) les 50 derniers titres et liens pour un affichage instantané, avec redimensionnement par la bordure inférieure, défilement infini, actualisation manuelle ou en arrière-plan et menu contextuel pour épingler, renommer ou supprimer.
  - **Adapter le style à l'espace de travail Gemini** : activé par défaut ; active la double colonne intégrée (conserve la barre latérale gauche et les boutons supérieurs, masque la barre latérale interne redondante et les bannières de téléchargement) et synchronise en temps réel le thème clair/sombre du client.
  - **Génération d'images 2K via Google Flow** : enregistre automatiquement le serveur MCP local `antigravity-plugin-google-flow` et son Skill pour réutiliser en priorité le quota Google Flow web afin de produire des images 2K enregistrées sur disque.
- **Améliorations d'interface** : habillage de l'espace de travail étendu à droite, couleur d'accent globale synchronisée sur `var(--primary)` en mode clair/sombre et bordure lumineuse.
- **Économie d'énergie** :
  - **Mode économie d'énergie sur batterie** : activé par défaut. Détecte le passage sur batterie via les interfaces système natives (`pmset` sur macOS, `power_supply` sur Linux, `PowerStatus` sur Windows) et applique automatiquement :
    1. Le remplacement des surfaces `backdrop-filter` coûteuses sur toute l'interface par des couleurs de cartes unies natives.
    2. L'arrêt des effets de balayage à 60 fps et des animations pulsantes, remplacés dans la barre latérale et les listes d'étapes par une **animation CSS pas à pas à 2,2 Hz sur la matrice 2×2 et des points de suspension séquentiels** afin d'économiser la batterie tout en indiquant que l'activité continue.
    3. La limitation du canevas de neige (30 fps et gel hors focus), l'atténuation progressive de la bordure lumineuse sur batterie, et l'espacement des cycles d'interrogation du compagnon et des tâches d'arrière-plan.
- **Compatibilité et correctifs natifs** :
  - **Corriger les problèmes d'interface connus de l'application officielle** : activé par défaut. Corrige le blocage de la barre d'aperçu macOS au glisser, le décalage de vue après fermeture d'une carte de confirmation, la traduction des menus contextuels de la barre latérale, le masquage accidentel de la neige au survol, l'affichage anticipé de la barre d'action avant la fin des tâches en arrière-plan et l'étiquette redondante `This computer` sur les projets locaux.
  - **Corriger les problèmes fonctionnels connus de l'application officielle** : activé par défaut. Empêche l'envoi d'un nouveau message en file d'attente d'annuler par erreur une question active du modèle en s'insérant devant.
  - La matrice de versions complète et la politique de retrait 3+1 sont détaillées dans [NATIVE_WORKAROUNDS.md](NATIVE_WORKAROUNDS.md).

### Compagnon de bureau (Settings → Desktop Pet)

- **Activer le compagnon de bureau** : activé par défaut. Si le binaire natif n'est pas encore installé localement, une fenêtre guidée apparaît après le démarrage ; vous pouvez aussi cliquer à tout moment sur **Installer / Réparer le programme** ou **Caresser**.
- **Apparence et alimentation** : menus déroulants avec icônes pour choisir parmi les 4 formes (**Prism / Gemini Spark / Ferro / Mobius**) et le mode d'alimentation (**Suivre le système / 3D sur secteur / 2D pixelisé sur batterie**).
- **Interactions** : lorsqu'une bulle persistante (attente de validation, fin de tâche ou erreur) est visible, un **simple clic** ramène la fenêtre principale correspondante au premier plan et efface l'alerte ; hors alerte, un **double clic** active Antigravity sur la session en cours. Un glisser au clic droit fait pivoter le modèle, et le menu contextuel permet de changer de forme, d'angle, de taille et de mode.

### Démarrage de l'application (Settings → Application → Startup)

- **Vue au démarrage** : Antigravity, Gemini ou **Mémoriser la dernière vue** (partagée entre les fenêtres et conservée après redémarrage).
- **Lancer à l'ouverture de session** : active ou désactive le démarrage automatique à la connexion (LaunchAgent sur macOS, `~/.config/autostart/` sur Linux, raccourci dans le dossier Démarrage utilisateur sur Windows).

### Raccourcis (Settings → Shortcuts)

Définit le raccourci interne permettant de basculer entre Antigravity et Gemini (`Ctrl+Alt+G` par défaut). Accepte les combinaisons `Ctrl+Alt` ou `Ctrl+Shift`, la réinitialisation ou la désactivation, avec prise d'effet immédiate et sans enregistrer de raccourci global système.

## Menu des modèles, curseur de réflexion et codes couleur d'approbation

- **Sélecteur de modèles** : conserve l'ordre officiel des modèles et la position du bouton d'actualisation, en ajoutant des icônes d'éditeur, des séparateurs de groupes, des descriptions multilingues et un curseur de réflexion à ressort à **double zone Orchestrator + Executor** (le niveau de réflexion est mémorisé par modèle dans le fichier privé `models.json`).
- **Barre inférieure et abréviation en fenêtre étroite** : à gauche du champ de saisie figurent `+`, le bouton multi-agents, l'anneau de contexte et le compteur `tok/s` sur 3 secondes ; à droite se trouvent le sélecteur de modèles, le niveau d'approbation sans bordure à codage couleur sémantique (bleu = demande de revue, vert = défaut, ambre = automatique, rouge = turbo), la dictée vocale et l'envoi. Quand la fenêtre rétrécit, tous les modèles (anciens et nouveaux) omettent en priorité le préfixe éditeur afin de garder le nom complet et le niveau (par exemple `Gemini Neon High` → `Neon High`).

## Activation, mise en pause et désactivation complète

Désactiver **Activer le plugin** dans **Réglages → Plugin → Mises à jour du plugin** (après confirmation) déconnecte le contrôle de l'ordinateur et le navigateur externe, arrête le compagnon de bureau, retire les éléments injectés et restaure les icônes d'origine tout en préservant vos préférences, vos sessions et vos brouillons. La réactivation est possible à tout moment au même endroit (les autorisations bureau et navigateur ne sont pas réactivées silencieusement et doivent être rouvertes manuellement).

Pour arrêter complètement le service d'arrière-plan :

- macOS : `./macos/disable.sh`
- Linux : `./linux/disable.sh`
- Windows : voir [windows/README.fr.md#mise-à-jour-et-désactivation](../../windows/README.fr.md#mise-à-jour-et-désactivation)

## Session Gemini et deux modes d'affichage

Gemini s'exécute dans une session WebView persistante et isolée : les liens externes s'ouvrent dans le navigateur système par défaut, les redirections de connexion Google restent dans la session embarquée, et aucun cookie du navigateur système ni identifiant Antigravity natif n'est importé.

- **Double colonne intégrée** : cliquer sur une conversation Gemini ou sur `+` dans la barre latérale gauche conserve la barre latérale d'Antigravity et charge la page Gemini réelle à droite ; le bouton en haut à droite reste **Gemini**.
- **Gemini natif plein écran** : cliquer sur le bouton **Gemini** en haut à droite passe en plein écran Gemini (avec sa barre latérale native et le thème clair/sombre synchronisé), tandis que le bouton en haut à droite devient **Antigravity** pour revenir en un clic. Les deux vues restent montées afin de ne perdre aucun brouillon lors de la bascule.

Le bac à sable WebView et l'isolation de contexte restent actifs : la page Gemini n'a accès ni à Node.js, ni aux ponts preload d'Antigravity, ni au pont de réglages du plugin.

## Répertoires de données locales et structure du dépôt

- macOS : `~/Library/Application Support/antigravity-plugin/` (runtime dans `runtime/`)
- Linux : `~/.config/antigravity-plugin/` et `~/.local/share/antigravity-plugin/`
- Windows : `%APPDATA%\antigravity-plugin\` et `%LOCALAPPDATA%\antigravity-plugin\`

Structure principale du dépôt :

- `common/` : injection de rendu multiplateforme, pages de réglages, lexiques en 8 langues, service de traduction anti-limitation, préférences et démon.
- `native/pet/` : code source du compagnon de bureau sur les trois plateformes (macOS Swift/Metal, Windows C++20/D3D11, Linux C++20/X11/EGL/GLES3) et protocole d'état partagé.
- `native/launcher-windows/` : code source du lanceur graphique Windows (`x64` / `arm64`).
- `macos/`, `linux/`, `windows/` : lanceurs par plateforme, attachement d'icônes, démarrage auto et scripts d'installation/désactivation.
- `tests/` : tests unitaires Node et tests de régression navigateur Playwright ; `common/distribution.json` liste les fichiers effectivement distribués.

## Contrôle de l'ordinateur et mentions

- Configuration et autorisations du contrôle de l'ordinateur : [COMPUTER_USE.md](COMPUTER_USE.md).
- Marques et attribution des ressources : [NOTICE.md](../../NOTICE.md) et [assets/SOURCES.md](../../assets/SOURCES.md).
