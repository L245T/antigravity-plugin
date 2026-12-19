<p align="center">
  <a href="../CONTEXT_BUDGET.md">简体中文</a> · <a href="../en/CONTEXT_BUDGET.md">English</a> · <a href="../zh-TW/CONTEXT_BUDGET.md">繁體中文</a> · <a href="../ja/CONTEXT_BUDGET.md">日本語</a> · <a href="../ko/CONTEXT_BUDGET.md">한국어</a> · <a href="../es/CONTEXT_BUDGET.md">Español</a> · <strong>Français</strong> · <a href="../de/CONTEXT_BUDGET.md">Deutsch</a>
</p>

# Fenêtre de contexte et budget de tokens

Deux indicateurs temps réel s'affichent en bas à gauche de la zone de saisie : un anneau d'occupation du contexte (gris sous `<70%`, jaune de `70%` à `89%`, rouge à `≥90%`) et, juste à côté, un compteur de débit instantané en `tok/s`. Ils restent masqués dans une nouvelle conversation vide et apparaissent dès qu'une donnée est disponible.

- **Survol de l'anneau** : aperçu rapide du pourcentage occupé et du nombre de tokens utilisés.
- **Clic sur l'anneau** : ouvre le détail complet : part des instructions système / outils, part de la conversation, marge restante, taux de succès du cache, puces de saut vers les tours compressés `#N` et bouton pour préremplir `/compact` dans le champ de saisie (sans envoi automatique).
- **Clic sur le compteur de débit** : calcule le débit en direct toutes les 3 secondes sur le dernier tour actif (en filtrant le défilement d'historique et la gigue de minuterie) et affiche une courbe de débit par tour défilable horizontalement, l'identifiant réel du modèle routé côté backend (par ex. `gemini-4-neon-r`) et l'horodatage.
- **Numéro de tour sur chaque réponse** : affiche le numéro de tour exact (par ex. `#75`) à côté de l'horodatage en bas de chaque réponse de l'assistant, compatible avec les listes virtualisées des longues conversations et indépendant de l'interrupteur de prise en charge de l'indicateur de contexte.

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top"><img src="../images/context-window.png" width="290" alt="Fenêtre de détail du contexte" /><br /><sub>Détail de la fenêtre de contexte</sub></td>
    <td width="50%" align="center" valign="top"><img src="../images/session-stats.png" width="290" alt="Statistiques de session et courbe de débit en direct" /><br /><sub>Statistiques de session et débit temps réel</sub></td>
  </tr>
</table>

## Prise en charge des données natives et étalonnage des limites

Dans **Réglages → Apparence → Paramètres avancés → Disposition des conversations**, sous l'option native « Indicateur de contexte et de quota », l'option **Prendre en charge l'indicateur de contexte natif** est activée par défaut :

- **Activée** : lit directement les données temps réel natives `ContextWindowUsage`, `TrajectoriesContextProvider` et Redux `clientModelConfigs` d'Antigravity, calibre automatiquement le plafond selon le modèle et le niveau de réflexion (compatible avec les anciens et nouveaux noms comme `Gemini Neon`, `Gemini Helium`, `Carbon` et `Hydrogen`) et masque l'icône officielle redondante. La **chronologie de santé des modèles** du tableau de bord sur 53 semaines suit également automatiquement les nouveaux modèles disponibles.
- **Désactivée** : masque immédiatement l'anneau du plugin et rend l'emplacement au composant natif `context-usage-indicator` (le numéro de tour `#N` en bas des réponses reste affiché).
- Aucun drapeau de fonctionnalité officiel ni paramètre de compte n'est modifié.

Lorsque les données temps réel natives ne sont pas disponibles, l'estimation de repli suit les règles suivantes :

- la capacité déduite du nom du modèle ainsi que le coût du prompt système et des outils restent des approximations indicatives ;
- les tokens mis en cache ne sont jamais comptés deux fois ;
- les statistiques d'instructions absentes sont affichées comme indisponibles, jamais fabriquées à `0`.

Pour les modèles dont le seuil de compression est connu, l'anneau calcule la progression par rapport à ce seuil, tandis que le panneau détaillé indique à la fois la marge avant compression et la capacité totale estimée ; pour les autres modèles, la progression se base directement sur la capacité totale :

- **Gemini Argon / Carbon / Hydrogen** : seuil de compression estimé à **512 000 tokens** (d'après la [précision officielle d'Antigravity](https://x.com/_mohansolo/status/2122119826575646918)).
- **Gemini 3.8 Flash, Claude Opus / Sonnet 5.5 et certains modèles Orchestrator** : estimés à **256 000 tokens** d'après les observations historiques du catalogue.
- **Gemini Neon** : capacité annoncée officiellement à **[1 million (1M) de tokens](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-4-neon/)** ; en attendant la confirmation d'un seuil de compression spécifique, la vue de repli affiche 1M.

## Implémentation

- `common/transcript-reader.cjs` : lecture bornée et en lecture seule des fichiers de transcription locaux (avec analyse dégradée automatique pour les conversations dépassant 32 Mo afin de ne pas perdre le débit sur les sessions très longues) et lecture seule via `node:sqlite` intégré des métadonnées `gen_metadata` dans `~/.gemini/antigravity/conversations/<uuid>.db` (identifiant réel du modèle routé, `time_to_first_token`, `streaming_duration`). Les fichiers inchangés restent en cache et le plugin ne provoque jamais de défilement automatique de l'interface.
- `common/context-budget.cjs` : maintient les compteurs globaux de conversation et l'étalonnage à double ancre en ignorant automatiquement l'ancienne télémétrie tour par tour.
- `common/context-budget.js` : gère le rendu de l'anneau et du panneau détaillé avec fermeture par `Esc` et repositionnement automatique dans les limites de la fenêtre.
- Le démon refuse toute lecture de transcription lorsque le plugin est désactivé ou occupé, et nettoie intégralement le DOM et les écouteurs lors du déchargement.

## Couverture de tests

Les tests de régression couvrent la conservation des compteurs globaux, le filtrage de l'ancienne télémétrie, le masquage sur conversation vide, la restitution à l'indicateur natif, le placement dans la barre inférieure, le rendu détaillé, les marqueurs de tours compressés et le positionnement adaptatif dans le viewport.
