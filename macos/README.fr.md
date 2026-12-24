<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.de.md">Deutsch</a>
</p>

# Guide d'installation et d'utilisation macOS

Documentation pour Mac Apple Silicon (`arm64`) et Intel (`x64`) d'[Antigravity Plugin](../README.fr.md).

## Prérequis

- Client macOS officiel **Google Antigravity** installé (par défaut dans `/Applications/Antigravity.app` ou `~/Applications/Antigravity.app`).
- Aucune installation séparée de Node.js n'est requise : le démon d'arrière-plan réutilise directement le runtime Node Electron intégré à Antigravity (`ELECTRON_RUN_AS_NODE=1`).
- L'application officielle `Antigravity.app`, `app.asar`, la signature de code et les bases de sessions restent strictement en lecture seule.

## Installation

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
chmod +x macos/install.sh macos/disable.sh macos/start.sh macos/build-app.sh
./macos/install.sh --launch
```

Options courantes :

- `--app-path "/path/to/Antigravity.app"` : indique un emplacement personnalisé pour le client officiel.
- `--source-sync` : lie `~/Applications/Antigravity (Customized).app` à votre dépôt local ; après un `git pull` ou une modification locale, il suffit de relancer l'application ou de cliquer sur « Rechargement à chaud » pour synchroniser incrémentalement sans relancer `install.sh`.
- `--no-app-wrapper` / `--no-launchd` : ignore la création de l'enveloppe `.app` ou du LaunchAgent d'arrière-plan.

### Construire un `.app` / `.dmg` autonome

`Antigravity (Customized).app` embarque le runtime et `macos/bootstrap.cjs`. Au premier lancement ou lors d'un changement de fichier, il synchronise automatiquement vers `~/Library/Application Support/antigravity-plugin/runtime` avec une protection anti-rétrogradation (une version plus récente installée via la mise à jour intégrée n'est jamais écrasée) :

```bash
./macos/build-app.sh --output ./dist --dmg
# Signature avec Apple Developer ID :
./macos/build-app.sh --output ./dist --sign "Developer ID Application: Your Name (TEAMID)" --dmg
```

## Démarrage au quotidien

Une fois installé, ouvrez **Antigravity (Customized)** par l'un des moyens suivants :

- Recherche Spotlight (`Cmd+Space`) en saisissant `Antigravity (Customized)`
- Depuis le Finder dans `~/Applications/Antigravity (Customized).app`
- Depuis le terminal avec `./macos/start.sh`

> Lancer directement `/Applications/Antigravity.app` n'active pas l'argument de débogage local (`--remote-debugging-port=0`) et le plugin ne s'attache pas. Si la version officielle est déjà ouverte, quittez-la complètement avec `Cmd+Q`, puis démarrez `Antigravity (Customized)`.

## Particularités macOS

- **Interface en 8 langues et traduction du raisonnement** : suivi de la langue système et 8 langues d'interface, synchronisation de la langue de planification de l'Agent et traduction paragraphe par paragraphe via Google Translate avec protection contre la limitation de débit.
- **Compagnon de bureau natif 3D/2D** : binaire universel autonome Swift + Metal 4×MSAA (`arm64` & `x64`, signé et notarié Apple Developer ID). Inclut les quatre formes (Prism, Gemini Spark, Ferro, Mobius), les satellites Subagent en étoile à quatre branches, la bascule automatique en 2D pixelisé à 8 fps sur batterie et le retour direct à la fenêtre principale par simple clic sur une bulle. Activé par défaut avec invite d'installation au premier démarrage si le binaire manque.
- **Économie d'énergie globale sur batterie** : interrupteur dédié dans **Réglages → Plugin → Économie d'énergie**. Détecte le passage sur batterie via `pmset` pour remplacer les surfaces `backdrop-filter` par des fonds unis, substituer les animations 60 fps par une matrice et des points de suspension pas à pas à 2,2 Hz, et réduire la fréquence de la neige et des interrogations d'arrière-plan.
- **Icônes dynamiques du Dock et de la barre de menus** : attache un Inspector local éphémère (`--inspect=127.0.0.1:0`, fermé immédiatement après) au lancement pour synchroniser l'icône couleur du Dock et l'icône monochrome template de la barre de menus.
- **Intégration Gemini (expérimental)** : gérée dans **Réglages → Plugin → Intégration Gemini**, avec préchauffage en arrière-plan par défaut ; en revenant sur la vue principale, le bouton en haut à droite repasse automatiquement sur **Antigravity**.
- **Démon d'arrière-plan et démarrage à l'ouverture de session** : gérés via des LaunchAgents utilisateur standard :
  - `~/Library/LaunchAgents/com.antigravity-plugin.helper.plist`
  - `~/Library/LaunchAgents/com.antigravity-plugin.autostart.plist`
- **Contrôle de l'ordinateur (Computer Use)** : télécharge et vérifie automatiquement le pilote universel macOS officiel `cua-driver-rs-0.85.0-darwin-universal-binary.tar.gz` pour une exécution directe ; la page de réglages inclut des boutons d'accès direct aux réglages système **Accessibilité** et **Enregistrement de l'écran et de l'audio du système**. Voir [docs/fr/COMPUTER_USE.md](../docs/fr/COMPUTER_USE.md).
- **Navigateur externe** : détecte automatiquement Chrome, Brave, Edge, Vivaldi, Opera et Chromium dans `/Applications` et `~/Applications`, avec support de l'extension Playwright et du mode débogage distant (CDP). Voir [docs/fr/BROWSER_USE.md](../docs/fr/BROWSER_USE.md).
- **Mises à jour du plugin** : vérification et mise à jour avec retour arrière sécurisé à partir des archives `darwin-universal` publiées sur `L245T/antigravity-plugin`. Voir [docs/fr/UPDATES.md](../docs/fr/UPDATES.md).

## Répertoires de données locales

- Configuration et état du plugin : `~/Library/Application Support/antigravity-plugin/`
- Runtime du plugin : `~/Library/Application Support/antigravity-plugin/runtime/`
- Données officielles Antigravity (lecture seule) : `~/Library/Application Support/Antigravity/`

## Désactivation et restauration

```bash
./macos/disable.sh
```

Ce script arrête le démon d'arrière-plan, supprime les LaunchAgents et restaure les icônes d'origine, tout en conservant vos préférences et votre session Gemini.
