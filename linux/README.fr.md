<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.de.md">Deutsch</a>
</p>

# Guide d'installation et d'utilisation Linux (x86-64 & ARM64)

Pour un démarrage rapide, voir le [README principal](../README.fr.md) ; pour l'ensemble des options, voir la [Référence de configuration](../docs/fr/CONFIGURATION.md).

## Environnements testés et dépendances

- AppImage officiel Antigravity Linux `x86-64` / `ARM64`.
- Environnement de bureau de référence testé : Zorin OS (GNOME Shell 46, Wayland, barre des tâches Zorin et AppIndicator).
- Node.js **22+** (requiert `fetch` et `WebSocket` intégrés).
- Python 3 (avec PyGObject/Gio), session `systemd` utilisateur, `update-desktop-database`, `gtk-update-icon-cache` ; le compagnon de bureau natif repose sur X11 + EGL/GLES3 + Cairo/Pango.

Le plugin s'attache à la couche de rendu via un port de débogage sur boucle locale et active explicitement les paramètres de débogage local dans le lanceur détecté ainsi que dans l'entrée de démarrage gérée par le plugin. L'icône de zone de notification est détectée selon l'environnement de bureau, sans garantie de couverture pour toutes les implémentations Linux.

## Installation

Installez d'abord la dernière version officielle de l'AppImage Antigravity. La découverte automatique inspecte en priorité les lanceurs `.desktop` dans les répertoires XDG utilisateur et système (pour un lanceur système, seule une surcharge utilisateur est générée, les répertoires système ne sont pas modifiés). Si aucun lanceur n'est trouvé, le script examine `~/.local/opt`, `~/.local/bin`, `~/Applications`, `~/AppImages` et le dossier Téléchargements (un lanceur est généré uniquement si une seule image est présente ; en présence de plusieurs versions distinctes, aucune supposition n'est faite).

Pour indiquer un chemin explicitement, lancez `systemctl --user edit antigravity-plugin.service` et ajoutez :

```ini
[Service]
Environment="AGPA_APPIMAGE=/absolute/path/Antigravity.AppImage"
Environment="AGPA_DESKTOP_FILE=/absolute/path/antigravity.desktop"
```

Enregistrez puis exécutez `systemctl --user restart antigravity-plugin.service`. Si le lanceur ne contient pas encore les options de débogage, le plugin ajoute automatiquement `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0` et les retire lors de la désactivation.

> Remarque : après une mise à jour automatique de l'AppImage officielle, le redémarrage peut omettre les paramètres de débogage local. Si une notification du plugin apparaît, enregistrez votre travail, choisissez **Quitter (Quit)** dans le menu, puis relancez Antigravity depuis le menu des applications pour rétablir la connexion.

Clonez le dépôt et lancez l'installation :

```bash
git clone https://github.com/L245T/antigravity-plugin.git
cd antigravity-plugin
./linux/install.sh
```

Pour synchroniser automatiquement les modifications de votre dépôt local à chaque démarrage :

```bash
./linux/install.sh --source-sync
~/.local/share/antigravity-plugin/linux/start.sh
```

Exécuter `./linux/start.sh` directement depuis le dépôt lance également une auto-installation la première fois ; les fichiers inchangés sont ignorés et une version plus récente mise à jour depuis l'application n'est jamais rétrogradée. L'installation ne nécessite ni `root` ni dépendances npm supplémentaires. Pour vérifier le service d'arrière-plan :

```bash
systemctl --user status antigravity-plugin.service
journalctl --user -u antigravity-plugin.service -n 30 --no-pager
```

Après l'installation, ouvrez Antigravity depuis votre lanceur d'applications (s'il tournait déjà sans paramètres de débogage, quittez-le complètement puis rouvrez-le une fois).

## Entrées principales

- **Réglages → Apparence** : mode d'icône d'application et de zone de notification ; interface en 8 langues (suivi système et 8 langues), synchronisation de la langue de planification de l'Agent et traduction par segments du raisonnement avec protection anti-limitation ; carte d'utilisation locale sur l'accueil et prise en charge de l'indicateur de contexte natif.
- **Réglages → Plugin** : mises à jour, rechargement à chaud et interrupteur général ; intégration Gemini (expérimental) et préchauffage en arrière-plan ; améliorations d'interface ; **Économie d'énergie** (repli du flou sur batterie, matrice et points de suspension pas à pas à 2,2 Hz, réduction de la cadence d'interrogation) ; interrupteurs de compatibilité et correctifs natifs.
- **Réglages → Compagnon de bureau** : compagnon natif autonome C++20 + X11/EGL/GLES3 + Cairo/Pango avec menu contextuel multilingue natif, évitement du plein écran, sélection des 4 formes et du mode d'alimentation par menu déroulant, et passage en 2D pixelisé à 8 fps sur batterie.
- **Réglages → Contrôle de l'ordinateur** : installation à la demande du pilote officiel Linux `x86-64`/`ARM64` Cua Driver `0.85.0`. Voir [docs/fr/COMPUTER_USE.md](../docs/fr/COMPUTER_USE.md).
- **Réglages → Raccourcis** : raccourci personnalisable pour basculer la vue (`Ctrl+Alt+G` par défaut).

## Fonctionnement des icônes dynamiques

Le plugin conserve l'identité officielle de l'application ainsi qu'un chemin d'icône stable, et sauvegarde les icônes d'origine pour permettre une restauration exacte. Pour contourner le cache d'icônes de GNOME sans redémarrer le Shell, l'assistant d'arrière-plan bascule très brièvement vers un thème temporaire vide héritant du thème actif, puis revient immédiatement au thème initial. L'icône de zone de notification utilise `custom-icons` d'AppIndicator (Zorin/GNOME) en ciblant l'identifiant d'indicateur Antigravity sans affecter les autres applications.

## Emplacements des fichiers locaux

```text
~/.local/share/antigravity-plugin/       Runtime du plugin et ressources d'icônes
~/.config/antigravity-plugin/projects.json
~/.config/antigravity-plugin/app.json
~/.config/antigravity-plugin/session.json  Dernière vue mémorisée
~/.config/antigravity-plugin/icon-originals/
~/.config/antigravity-plugin/asset-originals/
~/.config/antigravity-plugin/tray-settings-original.json
~/.config/antigravity-plugin/installation.json
~/.config/antigravity-plugin/bootstrap-state.json
~/.config/systemd/user/antigravity-plugin.service
~/.config/autostart/antigravity-plugin.desktop  Présent uniquement si le démarrage auto est activé
~/.config/Antigravity/Partitions/agpa-gemini/   Session web Gemini isolée
```

L'AppImage officielle, vos fichiers de projet et la base de conversations ne sont jamais modifiés. Ne supprimez pas manuellement `icon-originals/` afin de pouvoir restaurer les icônes d'origine à tout moment.

## Mise à jour et désactivation

Après avoir récupéré une nouvelle version du code, relancez simplement `./linux/install.sh`. Pour désactiver et restaurer les icônes :

```bash
./linux/disable.sh
```

Cette opération arrête le service d'arrière-plan et retire le démarrage automatique tout en conservant vos préférences, vos sauvegardes d'icônes et votre session Gemini. Enregistrez vos brouillons Gemini non envoyés avant d'exécuter le script.
