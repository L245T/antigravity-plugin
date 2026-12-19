<p align="center">
  <a href="../UPDATES.md">简体中文</a> · <a href="../en/UPDATES.md">English</a> · <a href="../zh-TW/UPDATES.md">繁體中文</a> · <a href="../ja/UPDATES.md">日本語</a> · <a href="../ko/UPDATES.md">한국어</a> · <a href="../es/UPDATES.md">Español</a> · <strong>Français</strong> · <a href="../de/UPDATES.md">Deutsch</a>
</p>

# Mécanisme de mise à jour du plugin

Après une installation initiale via le script de votre plateforme (macOS, Linux ou Windows), vous pouvez gérer la version du plugin directement depuis **Réglages → Plugin → Mises à jour du plugin (Settings → Plugin → Plugin updates)**.

- **Installer automatiquement les mises à jour du plugin** : activé par défaut sur les installations stables gérées. L'assistant d'arrière-plan vérifie les mises à jour toutes les 24 heures (plus une première vérification peu après le démarrage suivant l'installation initiale) ; la date de dernière vérification persiste après redémarrage et ne s'exécute que lorsque l'assistant tourne.
- **Rechargement à chaud** : réinjecte les derniers modules de rendu tout en conservant la session Gemini ouverte ; en mode synchronisation source (`source-sync`), les modifications locales sont synchronisées avant réinjection. Sous Windows, un arrêt gracieux avec nouvel essai temporisé sur tube nommé évite tout gel de fenêtre.
- **Vérifier les mises à jour** : interroge immédiatement GitHub sans attendre le cycle de 24 heures, même si les mises à jour automatiques sont désactivées. En cas d'erreur réseau, d'absence de version stable ou de limite de débit de l'API GitHub, la page affiche un message clair.
- **Installer la mise à jour (avec avertissement préalable de changement de version)** : affiche d'abord un avis adapté à la plateforme (macOS / Windows / Linux) avant de lancer l'installation synchrone après confirmation. Le plugin intercepte également l'entrée officielle « Redémarrer pour mettre à jour » d'Antigravity pour rappeler comment rouvrir via le lanceur personnalisé ; si une mise à jour automatique du client officiel redémarre sans les paramètres de débogage local, une notification système sur les trois plateformes vous invite à relancer par le raccourci personnalisé. L'installation automatique attend que la page de réglages/éditeur du plugin soit fermée et que la configuration du contrôle de l'ordinateur soit inactive.
- La page affiche la version installée, la dernière version stable, l'heure de la dernière vérification ainsi que la progression ou les erreurs éventuelles, tout en ignorant automatiquement les préversions et les rétrogradations.

## Vérifications de sécurité et retour arrière

Le mécanisme de mise à jour est indépendant de celui d'Antigravity et récupère les archives depuis les GitHub Releases de **L245T/antigravity-plugin**. Avant de remplacer le moindre fichier installé, il vérifie strictement la taille de l'archive, son empreinte SHA-256, le hachage de chaque fichier extrait, la plateforme cible, le numéro de version et la conformité du manifeste avec `common/distribution.json`, tout en rejetant toute traversée de chemin relatif, chemin en doublon ou cible de lien symbolique. La frontière de confiance repose sur GitHub HTTPS et la propriété du dépôt (le contrôle SHA-256 garantit l'intégrité, mais ne remplace pas une signature de code d'éditeur tiers).

La mise à jour ne remplace que les fichiers du répertoire runtime propre au plugin et ne touche ni à l'application officielle Antigravity, ni aux conversations/configurations, ni aux préférences du plugin. Pendant le redémarrage de l'assistant d'arrière-plan, la vue native et la vue Gemini embarquée restent montées. Le dossier transactionnel temporaire est nettoyé après succès ; si le nouvel assistant échoue à démarrer, le programme de mise à jour autonome revient automatiquement à la version précédente et la relance (si le retour arrière est lui-même interrompu par une panne système, il suffit de relancer le script d'installation de la plateforme).

Un reçu d'installation permet de détecter si le code installé a été modifié manuellement. Les installations locales modifiées, builds de développement et préversions `-dev` conservent le bouton **Vérifier les mises à jour**, mais suspendent l'écrasement automatique afin de ne pas perdre vos modifications non publiées. Relancer le script d'installation régénère le reçu. Une mise à jour du plugin ne modifie jamais votre dépôt Git source local.

## Implémentation par plateforme

- **macOS** : utilise un sous-processus de mise à jour détaché avec `launchctl bootout` / `bootstrap` pour redémarrer le LaunchAgent `com.antigravity-plugin.helper`, sans droits administrateur ; l'archive universelle `darwin-universal` couvre Apple Silicon (`arm64`) et Intel (`x64`).
- **Linux** : utilise une tâche de mise à jour `systemd` utilisateur séparée afin que le redémarrage de l'assistant n'interrompe pas l'installation.
- **Windows** : utilise un processus d'arrière-plan détaché et le lanceur utilisateur courant, sans droits administrateur ni service privilégié.

La configuration et l'état des mises à jour sont enregistrés dans le sous-dossier `updates/` du répertoire de configuration du plugin. Les archives publiées ne contiennent aucune donnée personnelle, conversation, identifiant ni Cua Driver. Les numéros de versions stables doivent être strictement croissants et ne sont jamais réutilisés.

## Construction pour les mainteneurs

`scripts/build-update.cjs` génère à partir de `common/distribution.json` les paquets de mise à jour `linux-x64`, `win32-x64` et `darwin-universal` ainsi que le manifeste `plugin-update.json` ; `scripts/build-pet-all-local.sh` produit les archives du compagnon de bureau natif pour l'ensemble des architectures (`darwin-universal`, `win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`) accompagnées de `SHA256SUMS.txt` (signature et notarisation Apple Developer ID sur macOS ; signature Certum Open Source Code Signing sur Windows pour les scripts, lanceurs et binaires du compagnon). GitHub Actions (`.github/workflows/checks.yml`) exécute en continu les contrôles de cohérence et les tests de régression sur les commits et PR, tandis que les artéfacts signés et notarisés sont assemblés localement puis publiés sur GitHub Releases. Les utilisateurs finaux n'ont besoin ni de Git ni d'outils de build pour se mettre à jour.
