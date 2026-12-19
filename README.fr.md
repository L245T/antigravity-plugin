<p align="center">
  <img src="assets/logos/antigravity.svg" width="72" alt="Antigravity Plugin" />
</p>

<h1 align="center">Antigravity Plugin</h1>

<p align="center">
  Outil compagnon non intrusif qui ajoute des fonctionnalités pratiques au client de bureau Google Antigravity, sans modifier l'installateur officiel, les signatures ni les bases locales.
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-2.0.0-2563eb?style=flat-square" alt="Version 2.0.0" /></a>
  <a href="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml"><img src="https://github.com/L245T/antigravity-plugin/actions/workflows/checks.yml/badge.svg?branch=main" alt="Checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-0BSD-16a34a?style=flat-square" alt="License 0BSD" /></a>
  <a href="NOTICE.md"><img src="https://img.shields.io/badge/unofficial-Google%20Antigravity-64748b?style=flat-square" alt="Unofficial" /></a>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#fonctionnalités-principales">Fonctionnalités</a> ·
  <a href="#compagnon-de-bureau">Compagnon de bureau</a> ·
  <a href="#fonctionnement-et-limites">Fonctionnement</a> ·
  <a href="#documentation">Documentation</a>
</p>

---

Antigravity fonctionne bien au quotidien, mais un usage intensif fait vite ressortir quelques manques : pas d'interface multilingue, aucune visibilité sur l'occupation de la fenêtre de contexte ni sur la vitesse de génération dans les longues sessions, une consommation batterie élevée sur portable à cause du flou plein écran et des animations continues, et la difficulté de repérer quelle fenêtre attend une validation quand plusieurs tâches tournent en parallèle.

Ce projet injecte ces extensions à l'exécution via un canal de débogage limité à la boucle locale (`127.0.0.1`). Le fichier `app.asar` officiel, les verrous de sécurité Electron et les bases de conversations restent intacts. Un interrupteur général dans les réglages permet de tout désactiver et de revenir à l'état d'origine à tout moment.

> Projet open source indépendant, sans affiliation ni aval de Google (voir [NOTICE.md](NOTICE.md)). L'application officielle [Google Antigravity](https://antigravity.google/download) doit être installée au préalable.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="middle"><img src="docs/images/home-overview.png" width="460" alt="Carte d'utilisation locale sur l'accueil et barre de saisie" /><br /><sub>Aperçu d'utilisation locale sur l'accueil et barre de saisie</sub></td>
    <td width="50%" align="center" valign="middle"><img src="docs/images/settings-plugin.png" width="460" alt="Page Réglages → Plugin" /><br /><sub>Page dédiée « Réglages → Plugin »</sub></td>
  </tr>
</table>

## Installation

Sur macOS et Windows, le plugin réutilise directement le runtime Node Electron embarqué dans Antigravity : il n'est pas nécessaire d'installer Node.js séparément. Sur Linux, Node.js 22+ est requis. Les instructions détaillées et les options se trouvent dans [macOS](macos/README.fr.md) · [Windows](windows/README.fr.md) · [Linux](linux/README.fr.md).

<details>
<summary>Afficher les commandes d'installation et de désactivation (macOS / Windows 11 / Linux)</summary>

<br />

### macOS (Apple Silicon & Intel)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh
./macos/install.sh --launch
```

Après l'installation, lancez l'application via `Antigravity (Customized).app` (ouvrir directement `Antigravity.app` n'active pas le port de débogage local et le plugin ne s'attache pas). Si vous suivez le dépôt source, ajoutez `--source-sync` à l'installation : après un `git pull`, un redémarrage ou un clic sur « Rechargement à chaud » synchronise automatiquement les changements. Pour désactiver, exécutez `./macos/disable.sh`. Voir [macos/README.fr.md](macos/README.fr.md).

### Windows 11 (x64 & ARM64)

```powershell
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Après l'installation, démarrez depuis `Antigravity (customized)` dans le menu Démarrer ou sur le bureau ; ajoutez `-SourceSync` pour synchroniser automatiquement le dépôt local. Pour désactiver, exécutez `%LOCALAPPDATA%\antigravity-plugin\windows\disable.ps1`. Voir [windows/README.fr.md](windows/README.fr.md).

### Linux (x86-64 & ARM64)

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Pour désactiver, exécutez `./linux/disable.sh`. Voir [linux/README.fr.md](linux/README.fr.md).

</details>

## Compagnon de bureau

Le compagnon de bureau tourne dans un processus natif totalement indépendant (Swift + Metal sur macOS, C++20 + D3D11 sur Windows, C++20 + X11/EGL/GLES3 sur Linux) afin de ne jamais charger le thread de rendu de la fenêtre principale. Les quatre animations ci-dessous ont été capturées image par image directement depuis le moteur Metal local :

<table width="100%">
  <tr>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-prism-live.png" width="150" alt="Rendu Metal réel de Prism" /><br />
      <strong>Arche antigravité (Prism)</strong><br />
      <sub>État réflexion + satellites Subagent en étoile à 4 branches</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-gemini-live.png" width="150" alt="Rendu Metal réel de Gemini Spark" /><br />
      <strong>Étoile Gemini (Gemini Spark)</strong><br />
      <sub>Rotation horaire en génération rapide (&gt;60 tok/s)</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-ferro-live.png" width="150" alt="Rendu Metal réel de Ferro" /><br />
      <strong>Orbe ferrofluide (Ferro)</strong><br />
      <sub>Ondes magnétiques pendant la sortie</sub>
    </td>
    <td width="25%" align="center" valign="top">
      <img src="docs/images/pet-mobius-live.png" width="150" alt="Rendu Metal réel de Mobius" /><br />
      <strong>Ruban de Möbius (Mobius)</strong><br />
      <sub>Lévitation rotative et cœur pulsant</sub>
    </td>
  </tr>
</table>

- **Suivi d'état sans changer de fenêtre** : au repos, le compagnon reste dans un coin de l'écran en veille à `0 Draw/s` ; il change automatiquement d'animation et affiche une bulle lors de la réflexion, de la génération rapide, d'une attente d'approbation, d'une fin de tâche ou d'une erreur. Lorsqu'une bulle persistante (approbation, fin, erreur) apparaît, un **simple clic** ramène directement la fenêtre concernée au premier plan et efface l'alerte ; en temps normal, un **double clic** active la session en cours.
- **Satellites de sous-agents** : lorsqu'un Subagent est lancé, de petites étoiles à quatre branches se détachent et orbitent autour du corps principal (jusqu'à 10 satellites avec inclinaison et vitesse propres), puis reviennent se fondre avec un effet de rebond à la fin de la tâche.
- **Passage automatique en 2D sur batterie** : rendu 3D sur secteur, bascule automatique vers un rendu 2D pixelisé à 8 fps sur batterie, et mise en retrait automatique lors d'une vidéo ou présentation en plein écran. L'apparence et le mode d'alimentation restent configurables dans **Réglages → Compagnon de bureau**.
- **Guide de premier lancement** : activé par défaut ; si le binaire natif n'est pas encore installé sur la machine, une boîte d'installation s'affiche une fois au démarrage pour récupérer le binaire signé correspondant à votre architecture en un clic.

## Fonctionnalités principales

### Interface en 8 langues et traduction du raisonnement

- Dans **Réglages → Apparence → Langue**, choix entre le suivi de la langue système et 8 langues : `English`, `简体中文`, `繁體中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`.
- La traduction de l'interface mémorise les chaînes d'origine côté rendu via `WeakMap`, ce qui garantit une restauration immédiate au retour à l'anglais ou à la désactivation du plugin ; si l'application officielle fournit son propre i18n, le plugin s'efface automatiquement pour éviter tout doublon.
- Option permettant d'insérer un bloc balisé dans `~/.gemini/GEMINI.md` afin que les plans et résumés d'étapes de l'Agent suivent la langue de l'interface (retiré proprement à la désactivation, sans toucher à vos propres règles).
- À l'ouverture d'un bloc de réflexion, traduction automatique paragraphe par paragraphe via Google Translate sans consommer le quota Gemini ; le processus principal gère une file concurrente, la fusion de segments et un backoff 429/403 pour éviter la limitation de débit sur les longs raisonnements, avec un bouton sur chaque bloc pour réafficher le texte original.

### Fenêtre de contexte, vitesse et utilisation locale

- **HUD de la barre de saisie** : ajoute à gauche du champ de saisie un anneau d'occupation du contexte (jaune à `70%`, rouge à `90%`, cliquable pour voir le détail et insérer `/compact` en un clic) ainsi qu'un compteur instantané sur 3 secondes en `tok/s` (avec analyse dégradée compatible avec les sessions de plus de 32 Mo, et graphique par tour sur clic).
- **Abréviation des noms de modèles en fenêtre étroite** : qu'il s'agisse des anciens noms ou des modèles renommés comme `Gemini Neon` et `Gemini Helium`, le préfixe éditeur est omis en priorité lorsque la fenêtre rétrécit afin de conserver le modèle et le niveau complets au lieu de tronquer en `Gem... High`.
- **Sélecteur de modèles et curseur de réflexion** : conserve l'ordre officiel des modèles et la position du bouton d'actualisation, en ajoutant des icônes d'éditeur, des séparateurs de groupes et un curseur de niveau de réflexion à **double zone Orchestrator + Executor**.
- **Tableau de bord d'utilisation locale** : affiche une carte synthétique sur la page d'accueil (masquée automatiquement sous 550 px de hauteur) et un tableau complet sur 53 semaines via **Voir l'utilisation** dans la barre latérale, avec une chronologie de santé des modèles qui s'adapte automatiquement aux nouveaux modèles. Voir [docs/fr/CONTEXT_BUDGET.md](docs/fr/CONTEXT_BUDGET.md).

<table width="100%">
  <tr>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/model-picker.png" width="240" alt="Sélecteur de modèles et curseur de réflexion" /><br /><sub>Sélecteur de modèles et niveau de réflexion</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/context-window.png" width="240" alt="Détail de la fenêtre de contexte" /><br /><sub>Détail de la fenêtre de contexte</sub></td>
    <td width="33.3%" align="center" valign="top"><img src="docs/images/session-stats.png" width="240" alt="Statistiques de session et débit temps réel" /><br /><sub>Statistiques de session et débit temps réel</sub></td>
  </tr>
</table>

### Mode économie d'énergie sur batterie

Lorsque l'ordinateur portable passe sur batterie, l'option **Réglages → Plugin → Économie d'énergie** (activée par défaut) applique automatiquement trois mesures :

1. Remplace le flou `backdrop-filter` coûteux sur toute l'interface par des fonds de cartes unis natifs afin de réduire la charge de composition GPU.
2. Coupe les effets de balayage à 60 fps et les animations pulsantes infinies, tout en remplaçant la matrice 2×2 et le texte de statut de la barre latérale et des listes d'étapes par une **animation CSS pas à pas à 2,2 Hz et des points de suspension séquentiels** afin d'économiser l'énergie sans donner l'impression d'un gel.
3. Réduit la cadence du canevas de neige (30 fps et pause hors focus) et espace les intervalles d'interrogation au repos du compagnon et des tâches d'arrière-plan.

### Intégration Gemini (expérimental)

- Activée depuis **Réglages → Plugin → Intégration Gemini** (fonctionnalité signalée comme expérimentale, susceptible de nécessiter des ajustements lors des évolutions du site Gemini), elle synchronise votre historique de conversations Gemini dans la barre latérale gauche : affichage instantané via cache local chiffré, hauteur redimensionnable par glisser-déposer, défilement infini et menu contextuel pour épingler, renommer ou supprimer. Les comptes éligibles affichent automatiquement l'entrée **Gemini Agent**.
- La double colonne intégrée et la vue Gemini plein écran en haut à droite partagent la même fenêtre préchauffée en arrière-plan ainsi qu'une session de connexion isolée, assurant une bascule quasi instantanée et un suivi automatique du thème clair/sombre d'Antigravity.

### Génération d'images 2K via Google Flow

- Activée dans **Réglages → Plugin → Extensions**, cette option enregistre automatiquement le serveur MCP local `antigravity-plugin-google-flow` et son Skill de génération d'images. Elle réutilise la session web partagée pour générer des images originales 2K via Google Flow (Nano Banana) enregistrées sans perte sur disque, préservant ainsi le quota de génération d'images natif d'Antigravity.

### Contrôle de l'ordinateur, navigateur externe, bibliothèque et correctifs officiels

- **Contrôle de l'ordinateur (Computer Use)** : téléchargement en un clic depuis **Réglages → Contrôle de l'ordinateur** de Cua Driver `0.77.0` vérifié par SHA-256, avec portée au choix entre « Bureau complet » et « Liste blanche d'applications ». Voir [docs/fr/COMPUTER_USE.md](docs/fr/COMPUTER_USE.md).
- **Navigateur externe** : prend en charge l'extension Playwright (groupes d'onglets colorés par tâche) et le débogage distant (CDP) pour réutiliser directement votre navigateur déjà connecté. Voir [docs/fr/BROWSER_USE.md](docs/fr/BROWSER_USE.md).
- **Bibliothèque hors ligne (Library)** : regroupe dans la barre latérale les fichiers générés ou envoyés en conversation, avec aperçu local hors ligne pour images, PDF, documents Office, Markdown, audio/vidéo et modèles 3D courants. Voir [docs/fr/LIBRARY.md](docs/fr/LIBRARY.md).
- **Correctifs temporaires pour l'application officielle** : interrupteurs réversibles dans **Réglages → Plugin → Compatibilité et correctifs** pour corriger le blocage de la barre d'aperçu macOS, les menus contextuels non traduits, le masquage accidentel de la neige au survol ou l'affichage prématuré de la barre d'action avant la fin des tâches en arrière-plan. Chaque correctif suit une politique de retrait : 3 versions d'observation après correction officielle, suppression à la 4e. Voir [docs/fr/NATIVE_WORKAROUNDS.md](docs/fr/NATIVE_WORKAROUNDS.md).

## Fonctionnement et limites

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-v2-dark.en.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-v2-light.en.svg" />
    <img src="docs/images/architecture-v2-light.en.svg" alt="Architecture bi-processus et frontières de confiance" width="100%" />
  </picture>
</p>

- **Aucune modification du paquet officiel** : binaires officiels, `app.asar`, Electron Fuses, signatures numériques et bases de conversations restent strictement en lecture seule.
- **Aucun proxy réseau** : toutes les requêtes d'authentification, de conversation et de quota continuent de partir directement d'Antigravity vers Google ; le plugin n'interpose aucun proxy ni relais.
- **Boucle locale uniquement** : le démon d'arrière-plan s'exécute avec `ELECTRON_RUN_AS_NODE=1`, se connecte uniquement au port de débogage sur `127.0.0.1` et n'expose son pont qu'à la fenêtre principale vérifiée. La WebView Gemini embarquée et les iframes d'aperçu restent isolées en bac à sable.
- **Réversible à tout moment** : l'interrupteur général « Activer le plugin » dans les réglages ainsi que les scripts `disable` de chaque plateforme arrêtent proprement les services d'arrière-plan et restaurent les icônes d'origine. Détails sur la confidentialité dans [docs/fr/PRIVACY.md](docs/fr/PRIVACY.md).

## Plateformes et état des signatures

| Plateforme | Guide | État |
| --- | --- | --- |
| macOS (Apple Silicon / Intel) | [macos/README.fr.md](macos/README.fr.md) | Développement principal et validation complète sur machine réelle ; compagnon universel et lanceur `.app` signés et notariés Apple Developer ID |
| Windows 11 (x64 / ARM64) | [windows/README.fr.md](windows/README.fr.md) | Ensemble des scripts `.ps1`, lanceurs double architecture et compagnon natif signés par Certum Open Source Code Signing ; recueil continu de retours terrain sur les fonctions bureau avancées |
| Linux (x86-64 / ARM64) | [linux/README.fr.md](linux/README.fr.md) | Fonctionnalités partagées et compagnon natif double architecture prêts, validés par tests automatisés et CI |

> Version stable actuelle : `v2.0.0`. Pour exécuter la suite complète de tests unitaires localement : `node --test tests/*.test.cjs`.

## Documentation

- Installation par plateforme : [macOS](macos/README.fr.md) · [Windows](windows/README.fr.md) · [Linux](linux/README.fr.md)
- Configuration et fonctionnalités : [Référence de configuration](docs/fr/CONFIGURATION.md) · [Contexte et budget de tokens](docs/fr/CONTEXT_BUDGET.md) · [Bibliothèque hors ligne](docs/fr/LIBRARY.md)
- Extensions d'automatisation : [Contrôle de l'ordinateur (Computer Use)](docs/fr/COMPUTER_USE.md) · [Navigateur externe](docs/fr/BROWSER_USE.md)
- Compatibilité et sécurité : [Correctifs natifs et retrait](docs/fr/NATIVE_WORKAROUNDS.md) · [Compatibilité hôte](docs/HOST_COMPATIBILITY.md) · [Confidentialité et données](docs/fr/PRIVACY.md) · [Mécanisme de mise à jour](docs/fr/UPDATES.md)
- Développement : [Guide de développement](docs/DEVELOPMENT.md) · [Guide de contribution](CONTRIBUTING.md)

## Remerciements et licence

- Merci à [Riccardo-Vecchi/antigravity-plugin](https://github.com/Riccardo-Vecchi/antigravity-plugin), dont l'approche multiplateforme non intrusive a servi de point de départ avant l'évolution indépendante et la refonte 2.0 de ce dépôt.
- Merci à [WhiteBr1ck/agy-powertools](https://github.com/WhiteBr1ck/agy-powertools) et [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style) pour leurs pistes sur le tableau de bord d'utilisation locale, le HUD de contexte et la localisation.
- Merci aux mainteneurs open source de Playwright, Cua Driver et des écosystèmes graphiques de chaque plateforme.

Le code de ce dépôt est distribué sous licence [0BSD](LICENSE). Les marques Google, Antigravity et Gemini ainsi que les logiciels officiels appartiennent à Google ; voir [NOTICE.md](NOTICE.md).
