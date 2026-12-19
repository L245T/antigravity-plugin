<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <a href="README.zh-TW.md">繁體中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <strong>Français</strong> · <a href="README.de.md">Deutsch</a>
</p>

# Guide d'installation et d'utilisation Windows (x64 & ARM64)

Compagnon Windows pour [Antigravity Plugin](../README.fr.md), partageant intégralement le code frontal avec macOS et Linux. L'application officielle, `app.asar`, les verrous de sécurité Electron, les données de compte et les bases de conversations restent en lecture seule.

**État actuel** : sous Windows, l'ensemble des scripts PowerShell d'installation et de lancement, les lanceurs GUI double architecture (`x64` / `arm64`) et le compagnon de bureau natif C++20 D3D11 sont signés par **Certum Open Source Code Signing**. L'installation standard, les raccourcis, le démarrage et la désinstallation sont validés sur Windows 11 ; les fonctions avancées comme le contrôle de l'ordinateur continuent de recueillir des retours terrain de la communauté.

## Prérequis

- Windows 11 (`x64` ou `ARM64`).
- Dernière version officielle du client Windows Antigravity téléchargée depuis le [site officiel Google](https://antigravity.google/download).
- Windows PowerShell 5.1 ou supérieur (inclus dans le système).
- Session utilisateur interactive standard, sans droits administrateur.

Certaines anciennes builds Windows officielles ayant été distribuées sans signature (`NotSigned`), le script d'installation accepte une build non signée, mais vérifie strictement que toute signature numérique présente est valide et émise par Google LLC. Téléchargez toujours le client uniquement depuis le canal officiel. L'installateur vérifie également les prérequis d'exécution : si une future version officielle désactive les capacités requises, il signale l'incompatibilité sans modifier le programme officiel.

## Installation et lancement

Depuis la racine du dépôt :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -Launch
```

Pour activer la synchronisation incrémentale automatique depuis le dépôt local (après une mise à jour du code, un simple redémarrage depuis le menu Démarrer synchronise sans relancer l'installateur) :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -SourceSync -Launch
```

Vous pouvez aussi exécuter directement `.\windows\start.ps1 -Launch` pour une auto-installation portable au premier lancement : les fichiers inchangés sont ignorés et une version plus récente mise à jour depuis l'application n'est jamais rétrogradée. Si le client officiel se trouve dans un dossier personnalisé :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\install.ps1 -AppExe 'D:\Apps\Antigravity\Antigravity.exe' -Launch
```

L'option `-ExecutionPolicy Bypass` ne s'applique qu'au processus courant et ne modifie pas la politique globale du système. Le script crée par défaut des raccourcis `Antigravity (customized)` dans le menu Démarrer et sur le bureau (ajoutez `-NoDesktopShortcut` pour ne pas créer l'icône sur le bureau).

Après l'installation, lancez l'application via `Antigravity (customized)`. Le lanceur active automatiquement le débogage du moteur de rendu sur un port de boucle locale aléatoire (compatible à la fois avec `http://127.0.0.1:<port>` des versions 2.40+ et l'ancien protocole `https://`). Si l'application avait été lancée via le raccourci officiel, fermez-la complètement avant de la rouvrir depuis le raccourci personnalisé. Si elle tourne déjà, le lanceur met simplement la fenêtre existante au premier plan sans redémarrer de force ni perdre vos brouillons.

## Entrées principales

- **Réglages → Apparence** : mode d'icône d'application et de zone de notification ; interface en 8 langues (Suivre le système, English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, Deutsch), synchronisation de la langue de planification de l'Agent (compatible CRLF) et traduction par segments du raisonnement avec protection contre la limitation de débit ; carte d'utilisation locale sur l'accueil et prise en charge de l'indicateur de contexte natif.
- **Réglages → Plugin** : mises à jour, rechargement à chaud en un clic et interrupteur général ; intégration Gemini (avec bandeau expérimental et préchauffage en arrière-plan) ; améliorations d'interface ; **Économie d'énergie** (repli du flou sur batterie, matrice et points de suspension pas à pas à 2,2 Hz, réduction de la cadence d'interrogation) ; interrupteurs de compatibilité et correctifs natifs.
- **Réglages → Compagnon de bureau** : compagnon natif autonome C++20 + D3D11 + DirectComposition (avec repli logiciel WARP et adaptation High DPI), sélection des 4 formes et du mode d'alimentation par menu déroulant ; activé par défaut avec fenêtre d'installation guidée au premier lancement si absent.
- **Réglages → Contrôle de l'ordinateur** : téléchargement à la demande de Cua Driver `0.77.0` vérifié et réglage de la portée d'accès. Voir [docs/fr/COMPUTER_USE.md](../docs/fr/COMPUTER_USE.md).
- **Réglages → Raccourcis** : raccourci personnalisable pour basculer la vue (`Ctrl+Alt+G` par défaut), réinitialisable ou désactivable.

## Icônes natives de fenêtre et de zone de notification

Au lancement, le lanceur ouvre brièvement l'Inspector du processus principal sur un port `127.0.0.1` aléatoire, attache un contrôleur d'icône léger puis referme immédiatement le port (avec délai d'expiration de sécurité). Ce contrôleur n'accepte qu'une liste blanche d'identifiants d'icônes et appelle les API d'icônes natives d'Electron en conservant le plateau système et le menu d'origine. La page Gemini embarquée reste complètement isolée de ce canal.

Remarque : Windows met parfois en cache l'icône des raccourcis épinglés à la barre des tâches. Il est conseillé de lancer directement `Antigravity (customized)` et de vérifier le rendu réel dans la barre des tâches.

## Démarrage automatique à l'ouverture de session

- L'entrée de registre utilisateur `Run` nommée `AntigravityLocalCustomizations` ne démarre que l'assistant d'arrière-plan au repos à l'ouverture de session ; elle n'ouvre pas automatiquement la fenêtre principale d'Antigravity.
- L'option « Lancer à l'ouverture de session » dans les réglages gère séparément `Antigravity Customizations.lnk` dans le dossier Démarrage de l'utilisateur sans toucher aux autres entrées.

## Emplacements des fichiers locaux

```text
%LOCALAPPDATA%\antigravity-plugin\          Runtime du plugin et ressources d'icônes
%APPDATA%\antigravity-plugin\app.json       Préférences de l'application
%APPDATA%\antigravity-plugin\projects.json  Icônes et couleurs personnalisées des projets
%APPDATA%\antigravity-plugin\session.json   Dernière vue mémorisée
%APPDATA%\antigravity-plugin\installation.json
%APPDATA%\antigravity-plugin\bootstrap-state.json
%APPDATA%\antigravity-plugin\windows-icon-request.json
%APPDATA%\antigravity-plugin\windows-native-status.json
%APPDATA%\antigravity-plugin\helper.log
%APPDATA%\antigravity-plugin\launcher.log
```

La configuration officielle reste dans `%APPDATA%\Antigravity`. La session Gemini embarquée est isolée de votre compte Antigravity et de votre navigateur système ; connectez-vous directement dans la vue si besoin.

## Mise à jour et désactivation

Après avoir récupéré une nouvelle version du code, relancez simplement `.\windows\install.ps1` depuis la racine du dépôt (la fenêtre principale en cours n'est pas fermée de force). Pour désactiver et restaurer :

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\antigravity-plugin\windows\disable.ps1"
```

Cette commande restaure les icônes d'origine, supprime les raccourcis créés par le plugin ainsi que l'entrée `Run` de l'assistant, et arrête ce dernier. Un lancement normal d'Antigravity retrouve alors l'application officielle pure. Vos préférences et votre session Gemini restent conservées localement.

## Périmètre de validation

- La logique partagée, les adaptateurs de chemins et d'état Windows, l'attachement/fermeture de l'Inspector local ainsi que la vérification syntaxique PowerShell sont couverts par la CI automatisée.
- Le contrôle de l'ordinateur (Computer Use) inclut l'extraction du pilote Windows x64 et le pont UI Automation, mais reste marqué comme expérimental en attente de davantage de retours sur les fenêtres élevées (UAC), le multi-écrans High DPI, l'écran verrouillé et le Bureau à distance.
