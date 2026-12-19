<p align="center">
  <a href="../BROWSER_USE.md">简体中文</a> · <a href="../en/BROWSER_USE.md">English</a> · <a href="../zh-TW/BROWSER_USE.md">繁體中文</a> · <a href="../ja/BROWSER_USE.md">日本語</a> · <a href="../ko/BROWSER_USE.md">한국어</a> · <a href="../es/BROWSER_USE.md">Español</a> · <strong>Français</strong> · <a href="../de/BROWSER_USE.md">Deutsch</a>
</p>

# Navigateur externe (External Browser)

Connecte votre navigateur Chromium habituel et ses sessions déjà authentifiées directement via l'outil officiel Google Chrome DevTools MCP, sans extension de navigateur ni installation manuelle de paquets. Pour le navigateur intégré ou d'autres backends natifs, consultez la [documentation officielle du navigateur Antigravity](https://antigravity.google/docs/browser).

## Étapes de connexion

1. Ouvrez **Réglages → Navigateur → Navigateur externe (Settings → Browser → External browser)** et activez l'interrupteur.
2. Sélectionnez le navigateur à connecter :
   - **macOS / Linux** : cliquez sur **Connecter le navigateur (Connect browser)** ; le plugin ouvre directement la page de réglages de débogage distant du navigateur.
   - **Windows** : copiez l'adresse affichée sur la page de réglages, collez-la dans la barre d'adresse du navigateur et ouvrez la page **Débogage distant (Remote debugging)**.
3. Activez **Autoriser le débogage distant (Allow remote debugging)** dans le navigateur. Sur Windows, revenez dans Antigravity et cliquez sur **Connecter le navigateur**. Validez ensuite la boîte d'autorisation affichée par le navigateur. Si plusieurs profils, fenêtres ou PWA sont ouverts, la demande d'autorisation peut apparaître dans une autre fenêtre : vérifiez chacune d'elles. Une fois la connexion établie, l'état se met à jour automatiquement dans les réglages.

Vous pouvez alors demander directement à Antigravity en conversation d'utiliser votre navigateur connecté pour naviguer, cliquer, remplir des formulaires, inspecter le DOM, prendre des captures d'écran ou analyser la console et les requêtes réseau. L'autorisation porte sur l'instance de navigateur connectée et non sur chaque onglet individuellement.

La première connexion peut prendre quelques instants le temps que le composant officiel initialise l'onglet actif ; un indicateur de progression s'affiche pendant cette étape. Si vous fermez par erreur la fenêtre d'autorisation du navigateur, cliquez à nouveau sur **Connecter le navigateur**. Si l'option de débogage distant n'apparaît pas, mettez à jour votre navigateur (la prise en charge varie selon les dérivés de Chromium). Les répertoires de profils personnalisés ne sont pas encore scannés automatiquement. Le plugin ne redémarre jamais le navigateur, ne modifie pas ses préférences, ne copie pas vos profils et n'expose pas de port de débogage en arrière-plan à votre insu.

## Contrôles

- **Navigateur (Browser)** : change le navigateur cible et ferme automatiquement la session précédente.
- **Activer / Désactiver** : la désactivation arrête le processus de l'outil, supprime son entrée MCP dédiée et ne laisse que l'interrupteur sur la page.

Le navigateur sélectionné est mémorisé localement. L'autorisation de débogage distant existante est réutilisée lorsque le navigateur le permet, mais celui-ci peut redemander confirmation si nécessaire. Les règles natives d'approbation MCP d'Antigravity s'appliquent normalement. Les outils de navigateur externe sont réservés à l'Agent natif Antigravity et ne sont jamais exposés à la page Gemini embarquée.

### Bannière d'automatisation du navigateur

La bannière « contrôlé par un logiciel de test automatisé » affichée en haut du navigateur est gérée par le navigateur lui-même ; le plugin ne peut ni la modifier ni la masquer. L'Agent dispose de l'outil **release_browser** pour libérer le contrôle dès la fin de sa tâche ; en filet de sécurité, le plugin se déconnecte aussi automatiquement après **60 secondes d'inactivité navigateur** (y compris après un test de connexion), en attendant la fin des opérations en cours. Actualiser la page de réglages ou découvrir les outils ne maintient pas la connexion et ne reconnecte pas automatiquement ; les fenêtres et onglets ouverts restent intacts. La prochaine tâche navigateur rétablit la connexion à la demande. L'état **Prêt à la demande (Ready when needed)** indique que la configuration est validée et que le contrôle est actuellement relâché. Si la bannière persiste après déconnexion, désactivez puis réactivez **Autoriser le débogage distant** dans le navigateur pour la réinitialiser. N'utilisez pas d'arguments de lancement visant à masquer cette bannière.

## Compatibilité

Le plugin utilise directement le paquet officiel non modifié `chrome-devtools-mcp` (version auditée épinglée : **1.12.0**). Si la version embarquée dans Antigravity est trop ancienne, le clic sur Connexion télécharge automatiquement cette version précise depuis npm, vérifie son intégrité SHA-512 et l'extrait en privé dans le dossier de configuration du plugin, sans commande `npm`, sans extension de navigateur et sans copie de profil. Si la version intégrée suffit, elle est réutilisée directement. Les cibles officiellement prises en charge sont Chrome et Chrome for Testing ; Brave, Edge, Chromium, Vivaldi et Opera apparaissent aussi dans la liste lorsqu'ils sont détectés et fonctionnent via le même protocole DevTools (selon l'implémentation de chaque navigateur). Sur macOS, les navigateurs pris en charge sont recherchés automatiquement dans `/Applications` et `~/Applications`.

La commande native `/browser` continue d'utiliser la configuration navigateur propre d'Antigravity. Cette fonctionnalité fournit les outils DevTools officiels via un enregistrement MCP séparé sans détourner la commande native.

## Nettoyage de l'ancienne extension

Le plugin ne déploie plus et ne dépend plus de l'ancienne extension Antigravity Browser. Les utilisateurs existants peuvent la désinstaller directement depuis la page des extensions du navigateur sans affecter leur profil, leurs sessions ni leur historique.

## Documentation amont

- [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- [Configuration de la connexion navigateur](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)
- [Documentation de la commande native `/browser` d'Antigravity](https://antigravity.google/docs/commands/browser)
