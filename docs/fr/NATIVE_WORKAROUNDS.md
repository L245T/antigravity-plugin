<p align="center">
  <a href="../NATIVE_WORKAROUNDS.md">简体中文</a> · <a href="../en/NATIVE_WORKAROUNDS.md">English</a> · <a href="../zh-TW/NATIVE_WORKAROUNDS.md">繁體中文</a> · <a href="../ja/NATIVE_WORKAROUNDS.md">日本語</a> · <a href="../ko/NATIVE_WORKAROUNDS.md">한국어</a> · <a href="../es/NATIVE_WORKAROUNDS.md">Español</a> · <strong>Français</strong> · <a href="../de/NATIVE_WORKAROUNDS.md">Deutsch</a>
</p>

# Suivi des correctifs natifs et politique de retrait

Ce plugin propose dans **Réglages → Plugin → Compatibilité et correctifs** deux interrupteurs indépendants destinés à corriger temporairement certains défauts connus de l'application officielle Antigravity, sans jamais modifier les binaires officiels :

- **Corriger les problèmes d'interface connus de l'application officielle** (`nativeWorkarounds`, implémenté dans [common/native-workarounds.js](../../common/native-workarounds.js))
- **Corriger les problèmes fonctionnels connus de l'application officielle** (`nativeFunctionalWorkarounds`, implémenté dans [common/native-workarounds.js](../../common/native-workarounds.js))

> Tous ces correctifs sont des rustines réversibles appliquées à l'exécution. En cas d'anomalie, mettez d'abord à jour Antigravity vers la dernière version ou coupez l'interrupteur correspondant dans les réglages.

## Cycle de vie et politique de retrait 3+1

Pour éviter d'accumuler des rustines obsolètes au fil des sorties officielles ou de masquer de nouvelles fonctions natives, chaque correctif suit une règle uniforme : **« compatibilité conditionnelle sur 3 versions officielles d'Antigravity, suppression directe à la 4e version d'Antigravity »** (le décompte porte sur les **versions officielles d'Antigravity**, pas sur les correctifs mineurs du plugin) :

| Phase | Condition d'entrée | Comportement du plugin | Durée |
| --- | --- | --- | --- |
| **1. Correctif actif (Active)** | Le défaut est toujours présent dans la dernière version officielle auditée d'Antigravity | Activé par défaut, désactivable dans les réglages | Jusqu'à confirmation d'une correction officielle |
| **2. Compatibilité conditionnelle (Conditional)** | Une version officielle d'Antigravity (comptée comme version 1) corrige le défaut ou introduit une capacité native équivalente | Passe en **détection de fonctionnalités à l'exécution (Feature Detection)** : devient inactif (`no-op`) dès que la correction officielle est détectée et n'intervient qu'en secours sur les anciens clients | **3 versions officielles consécutives d'Antigravity** (versions 1, 2 et 3 à compter de la première version corrigée) |
| **3. Retiré (Removed)** | 3 versions officielles d'Antigravity franchies sans régression | **Suppression directe** de la logique, des styles et des textes de réglage lors de l'adaptation à la **4e version officielle d'Antigravity**, puis archivage dans ce document en invitant les anciens clients à se mettre à jour | Suppression permanente |

> **Gestion des régressions** : si le défaut réapparaît dans une version officielle durant la fenêtre conditionnelle de 3 versions (régression), le compte à rebours est interrompu et l'entrée repasse en **Phase 1 (Correctif actif)**.

---

## Matrice des problèmes et versions

> Dernier audit effectué sur le paquet bureau officiel : **Antigravity `2.39.0`** (date d'audit : `2026-12-08`).

| ID | Catégorie | Résumé du problème | Interrupteur | Versions officielles affectées | Première version officielle corrigée / native | Phase actuelle | Compteur de retrait (versions Antigravity : fenêtre de 3 → retrait à la 4e) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `UI-01` | Interface | Sous macOS, les boutons supérieurs de l'aperçu média sont bloqués par la zone de glissement de la barre de titre | Corriger les problèmes d'interface connus | `≤ 2.39.0` | Non corrigé | Correctif actif | Compte à rebours non démarré |
| `UI-02` | Interface | Écran vide occasionnel ou décalage de défilement après fermeture d'une carte inline de confirmation ou de question | Corriger les problèmes d'interface connus | `≤ 2.37.x` (fortement atténué en `2.38.0+`) | `2.38.0` (ancrage de fin ajouté à la liste virtualisée, sous observation) | Compatibilité conditionnelle (déclenchement sur symptôme) | `0 / 3` (compte à rebours de 3 versions lancé dès confirmation de stabilité continue) |
| `UI-03` | Interface | Remplace le clic droit des lignes de conversation et en-têtes de projet de la barre latérale par le menu DOM localisable à trois points | Corriger les problèmes d'interface connus | `≤ 2.39.0` (`2.38+` utilise un NSMenu natif non traduisible et sans édition de projet) | Aucun menu contextuel DOM localisable | Correctif actif | Compte à rebours non démarré |
| `UI-04` | Interface | Affichage intempestif du bouton flottant « Hide snow » au survol du haut de la zone de saisie | Corriger les problèmes d'interface connus | `≤ 2.39.0` | Bouton flottant non retiré (`2.38+` ajoute le clic droit sur la crête de neige ; `2.39.0` ajoute l'icône Material `close` et un double canevas saisonnier) | Correctif actif | Compte à rebours non démarré |
| `UI-05` | Interface | Affichage prématuré de la barre d'action de fin de tour (copier / fork / durée) alors qu'une tâche d'arrière-plan ou un sous-agent tourne encore | Corriger les problèmes d'interface connus | `≤ 2.42.x` | Non corrigé | Correctif actif | Compte à rebours non démarré |
| `UI-06` | Interface | Répétition superflue de l'étiquette `This computer` sur les projets locaux et sous-titres de sessions dans la barre latérale | Corriger les problèmes d'interface connus | `≤ 2.42.x` | Non corrigé | Correctif actif | Compte à rebours non démarré |
| `FN-01` | Fonctionnel | En mode file d'attente, envoyer un message pendant une question active du modèle (`ask_question`) annule la question et contourne la file | Corriger les problèmes fonctionnels connus | `≤ 2.39.0` | Non corrigé | Correctif actif | Compte à rebours non démarré |

---

## Audit technique et critères par entrée

### `UI-01` : Boutons supérieurs de l'aperçu média bloqués par la zone de glissement macOS

- **Symptôme** : sur macOS, à l'ouverture de la modale d'aperçu image/vidéo (`[data-testid="media-modal"]`), la barre d'actions supérieure (copier, télécharger, fermer) tombe dans la zone de glissement de la barre de titre transparente Electron : cliquer dessus déplace la fenêtre au lieu d'activer le bouton.
- **Audit (`2.38.0`)** : **toujours présent**. `desktopWindow.enableDrag` vaut `true` par défaut sous Electron macOS ; d'autres modales comme les réglages déclarent `WebkitAppRegion: "no-drag"`, mais `media-modal`, `media-modal-header` et le conteneur externe ne le définissent toujours pas.
- **Correctif du plugin** : injecte `-webkit-app-region: no-drag !important` sur `[data-testid="media-modal"]` et ses boutons internes.
- **Passage en compatibilité conditionnelle** : dès que `media-modal` ou son conteneur officiel déclare `-webkit-app-region: no-drag`, bascule en détection du style calculé avec retrait automatique et lancement du cycle 3+1.

### `UI-02` : Zone vide occasionnelle après fermeture d'une carte inline de confirmation ou de question

- **Symptôme** : après validation ou repli d'une carte inline d'autorisation ou de question en bas de conversation, la hauteur de la liste virtualisée chute brusquement et le viewport peut rester sur une zone vide ou mal ancré en bas.
- **Audit (`2.38.0`)** : **nettement atténué, conservé comme garde-fou léger sous observation**. La liste virtualisée de `2.38.0` ajoute `anchorTo === "end"` et `pendingScrollAnchor` ; le `recoverScroll` du plugin n'intervient qu'après un clic sur un bouton de confirmation et uniquement si aucun message n'est visible dans le viewport ou si l'ancrage en bas chute brutalement, sans jamais réécrire le défilement en situation normale.
- **Condition de retrait** : une fois confirmée la disparition complète du problème sur `2.38.0` et versions suivantes, lancement du compte à rebours sur 3 versions et suppression à la 4e.

### `UI-03` : Clic droit localisable via le menu DOM à trois points dans la barre latérale

- **Symptôme** : les anciennes versions ne proposaient pas de menu contextuel sur les lignes de conversation (`[data-testid="conversation-row-sidebar"]`) ni sur les en-têtes de projet (`[data-testid="project-header"]`). La version `2.38.0` a introduit un clic droit via `window.electronNative.showContextMenu`, mais celui-ci affiche un **menu système natif en anglais (AppKit NSMenu)** rendu par le processus principal Electron, hors du DOM et derrière un `window.electronNative` figé par `contextBridge` : le plugin ne peut ni le traduire ni y exposer l'entrée « Modifier l'icône / couleur du projet » injectée dans le menu DOM à trois points.
- **Audit (`2.38.0`)** : **correctif maintenu actif**. Lorsque l'option est activée, le plugin intercepte le clic droit sur les lignes de conversation, les en-têtes de projet et la crête de neige (`[data-testid="holiday-snow-ridge-hit"]`) pour ouvrir le menu DOM à trois points entièrement localisé (avec édition d'apparence du projet ou masquage de la neige). Couper l'interrupteur rend immédiatement le menu système natif de `2.38.0`.
- **Condition de retrait** : dès que l'application officielle proposera un menu contextuel localisé ou un menu DOM extensible, démarrage du cycle de retrait 3+1.

### `UI-04` : Masquage du bouton flottant « Hide snow » au survol

- **Symptôme** : lorsque les touches saisonnières sont actives, approcher le curseur du haut de la zone de saisie fait apparaître un bouton flottant « Hide snow », source de clics involontaires et de gêne visuelle.
- **Audit (`2.39.0`)** : **toujours présent**. Le bouton flottant (`[data-testid="holiday-frost-dismiss-button"]`) embarque une icône Material (`textContent` égal à `"hide snowclose"`, `aria-label="Hide Seasonal Touches"`) et `2.39.0` ajoute le canevas de givre `[data-testid="holiday-frost-overlay"]`. Le plugin identifie désormais le bouton via `data-testid` tout en filtrant le texte d'icône, et applique la limitation de fréquence sur batterie/arrière-plan aux deux canevas (neige et givre).
- **Correctif du plugin** : masque le bouton au survol par défaut et ne l'affiche qu'au clic droit sur la zone de neige en haut du champ de saisie.
- **Condition de retrait** : si l'application officielle retire le bouton flottant au survol (en ne gardant que le clic droit ou un réglage), passage en cycle 3+1.

### `FN-01` : Envoi en mode file d'attente annulant par erreur une question active du modèle

- **Symptôme** : lorsque « Messages en file d'attente (Queued messages) » est réglé sur **File d'attente (Queue / `WHEN_IDLE`)** et que le modèle attend une réponse via `ask_question`, envoyer un nouveau message annule la question en cours (laissée sans réponse) et envoie immédiatement le nouveau message en doublant les messages déjà en file.
- **Audit (`2.38.0`)** : **toujours présent**. La fonction d'envoi `U6c` de `2.38.0` code encore en dur que, dès que `cancelActiveQuestionBeforeSend` existe, elle l'invoque sans condition et écrase `deliveryStrategy` par `NEXT_INVOCATION`.
- **Correctif du plugin** : installe avant l'envoi une garde dynamique réversible sur `cancelActiveQuestionBeforeSend` : en mode file d'attente, si l'utilisateur n'a utilisé ni `Alt+Enter` ni le bouton « Envoyer maintenant » de la carte de file, la garde retourne `undefined` afin de préserver la question active et de placer le message normalement dans la file.
- **Passage en compatibilité conditionnelle** : dès que `U6c` respectera nativement la stratégie `WHEN_IDLE`, passage en détection comportementale à l'exécution (retrait automatique si l'application ne force plus l'écrasement) puis cycle 3+1.

---

## Liste de vérification avant publication

Avant chaque mise à jour du plugin accompagnant une nouvelle version d'Antigravity :

1. Vérifier l'état des entrées ci-dessus dans le dernier bundle frontal officiel d'Antigravity et mettre à jour la version et la date d'audit.
2. Si un défaut a été corrigé officiellement :
   - convertir son implémentation en détection de fonctionnalités à l'exécution (inactif sur nouvelle version, secours sur ancienne), passer son état à **Compatibilité conditionnelle** et démarrer la fenêtre de 3 versions.
3. N'incrémenter le compteur (`1/3` → `2/3` → `3/3`) d'une entrée en **Compatibilité conditionnelle** que lorsqu'une **nouvelle version officielle d'Antigravity** est publiée sans régression ; les versions mineures ou correctifs du plugin ne consomment pas ce compteur.
4. Lorsqu'une entrée passe la **4e version officielle d'Antigravity** sans régression :
   - supprimer sa logique dans `common/native-workarounds.js` ;
   - nettoyer les libellés correspondants dans `common/app-settings.js` et `common/locales.json` (pour les 8 langues) ;
   - mettre à jour `tests/native-workarounds.test.cjs` et consigner la version de retrait dans « Archive des correctifs retirés » ci-dessous.

## Archive des correctifs retirés

(Aucune entrée retirée définitivement à ce jour ; `UI-03` sera la première entrée à entrer dans le cycle de retrait 3+1 dès que le support officiel sera réuni.)
