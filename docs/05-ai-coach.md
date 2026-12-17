# 05 — Coach IA personnel

## Architecture
```
App ──(JWT Supabase)──▶ Edge Function `coach` ──▶ API Claude (claude-opus-5-5)
                             │
                             └─ lit les données de l'utilisateur dans Postgres (RLS avec son JWT)
```
- La **clé API Anthropic** est un secret de l'Edge Function (`supabase secrets set ANTHROPIC_API_KEY=…`) ; elle n'est jamais dans l'app.
- SDK officiel `@anthropic-ai/sdk` (TypeScript, compatible Deno), modèle `claude-opus-5-5`, effort `medium` pour les bilans et `low` pour le chat rapide, avec le repli serveur `fallbacks: "default"` activé en cas de refus.
- Disponible uniquement si `profiles.ai_consent = true`, et en ligne. Hors ligne, l'écran Coach l'indique clairement ; le bilan déterministe (`04` §8) reste disponible.
- Limite de débit : 30 requêtes par jour et par utilisateur (compteur côté serveur).

## Garde-fou : ne jamais inventer
1. **Les chiffres sont calculés par le serveur, pas par le modèle.** La fonction construit un objet `facts` (minutes planifiées et réalisées par catégorie, tâches faites et manquées, habitudes, score, objectifs en retard, créneaux libres des 7 prochains jours) avec les mêmes fonctions `src/domain` que l'app (code partagé).
2. Le prompt système impose de n'utiliser **que** les valeurs de `facts`, et de répondre « je n'ai pas cette donnée » sinon.
3. **Sortie structurée** (`output_config.format`, schéma JSON) pour les bilans et les replanifications : `{ summary, observations[{text, fact_keys[]}], suggestions[{text, action?}] }`. Chaque observation doit citer les clés de `facts` utilisées, et le serveur **rejette** une observation qui cite une clé inexistante.
4. Les **actions proposées** (déplacer une tâche, réduire la cible d'une habitude, découper un objectif) sont renvoyées sous forme de propositions typées ; l'app les affiche avec un bouton Appliquer. Rien n'est modifié sans le geste de l'utilisateur.

## Capacités (cahier des charges §10)

| Demande | Mise en œuvre |
|---|---|
| Analyser l'emploi du temps, détecter la surcharge | `facts.capacity`, `facts.planned_vs_actual` → observations |
| Objectifs irréalistes | Comparer le temps restant estimé (tâches liées) au temps libre disponible jusqu'à l'échéance |
| Périodes de productivité | Histogramme des minutes de focus par heure de la journée sur 28 jours |
| Réorganiser / répartir le retard | Le modèle choisit parmi des créneaux libres **fournis par le serveur** ; il ne peut pas en inventer |
| Bilan quotidien / préparation de la semaine | Bouton depuis la Daily Review / le bilan du lundi |
| Objectifs oubliés | Objectifs actifs sans tâche ni activité depuis 14 jours |

## Ton
Constructif, direct, motivant, en français et en tutoiement. Pas de culpabilisation : un manque est présenté comme une information, accompagné d'une proposition réaliste. Exemple attendu :
> « Tu avais prévu 3 h de formation aujourd'hui, tu en as fait 1 h 20. Je peux répartir les 1 h 40 restantes sur jeudi et samedi, où tu as des créneaux libres, sans dépasser ta capacité. »

## Confidentialité
Seuls les titres des tâches et des objectifs et des agrégats sont envoyés, jamais l'e-mail ni les notes libres (sauf si l'utilisateur colle lui-même du texte dans le chat). L'historique du coach peut être effacé depuis le profil.
