<div align="center">

# dsh-api-lab

**Atelier API OpenAPI 3.1 et GraphQL à indexation paresseuse pour DeepSeek Harness**

Version actuelle `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 outils fixes` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (compatible avec le mode PTC par défaut de `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Atelier OpenAPI 3.1 / GraphQL à indexation paresseuse
<!-- /automd:compat -->

## Problème et positionnement

Enregistrer des centaines de points de terminaison OpenAPI ou GraphQL comme outils individuels sature rapidement la fenêtre de contexte de l'agent et augmente les risques d'appels involontaires. `dsh-api-lab` s'appuie sur un **index local paresseux** exposant uniquement **6 outils fixes**, permettant de rechercher à la demande, d'inspecter un schéma unique, de comparer deux versions et d'exécuter des requêtes protégées avec `readOnly: true` par défaut.

- **Zéro surcharge d'outils** : Indexe OpenAPI 3.1, GraphQL SDL (arguments multilignes et docstrings à triples guillemets inclus) et importe directement les collections Postman v2.0/v2.1 et Insomnia v4.
- **Zéro secret en clair** : Les en-têtes d'authentification sont injectés côté hôte via `dsh-keyseam` (`perrylinkSecret`) ; les importateurs convertissent `req.auth`, secrets d'URL et en-têtes sensibles en `${credential:REF}`, et `api_export_curl` masque automatiquement les en-têtes sensibles.
- **Portail de sécurité en profondeur** : `api_request` applique une protection SSRF avec résolution DNS à chaque redirection (`assertSafeApiUrlWithDns`), supprime les en-têtes d'authentification lors des redirections cross-origin et soumet les mutations HTTP/GraphQL à `ctx.approval` en mode Fail-Closed.

## Architecture et flux de données

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="Architecture de l'atelier API à indexation paresseuse dsh-api-lab" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Ingestion et analyse des spécifications** : `api_register_spec` analyse OpenAPI 3.1, GraphQL ou Postman/Insomnia avec limites de profondeur (32) et d'endpoints (2000), ainsi qu'une protection contre la pollution de prototype (`__proto__`/`constructor`/`prototype`).
2. **Recherche à la demande et résumés** : `api_search_endpoints`, `api_get_endpoint_schema` et `api_diff_specs` renvoient des résumés bornés par `maxSummaryBytes`.
3. **Portail SSRF et approbation** : `api_request` contrôle `allowedDomains`, vérifie le SSRF DNS par saut, nettoie les identifiants en cross-origin et applique `readOnly` / `ctx.approval` Fail-Closed.
4. **Exécution sûre et export masqué** : Injecte les vrais identifiants côté hôte via `dsh-keyseam`, ou exporte des commandes masquées via `api_export_curl`.

## Démarrage rapide

### 1. Installer le plugin

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. Monter `cordis.patch.yml` dans votre profil

```yaml
- insert:
    - id: perrylink-api-lab
      name: 'dsh-api-lab'
      config:
        enabled: true
        readOnly: true
        allowedDomains: []
        maxSummaryBytes: 8192
```

### 3. Lancer une vérification en lecture seule

Essayez dans votre session :
> Utilise `api_register_spec` pour importer `./openapi.yaml`, recherche tous les endpoints `/users` et exporte une commande `curl` masquée avec `api_export_curl`.

Pour les API authentifiées, configurez des emplacements d'identifiants dans `dsh-keyseam` (les spécifications publiques fonctionnent localement sans identifiants).

## Capacités et limites de sécurité

| Outil | Niveau de permission | Usage et durcissement de sécurité |
| :--- | :--- | :--- |
| `api_register_spec` | Index local | Analyse et met en cache OpenAPI 3.1 / GraphQL / Postman / Insomnia ; protection contre la pollution de prototype, profondeur max 32 et 2000 endpoints |
| `api_search_endpoints` | Lecture seule | Recherche les endpoints indexés par mot-clé, méthode HTTP ou chemin |
| `api_get_endpoint_schema` | Lecture seule | Déréférence `$ref` en toute sécurité et renvoie le schéma d'un endpoint dans la limite `maxSummaryBytes` |
| `api_request` | Lecture / Écriture approuvée | SSRF par saut via `assertSafeApiUrlWithDns` + suppression d'auth cross-origin + injection `dsh-keyseam` + `ctx.approval` Fail-Closed |
| `api_diff_specs` | Lecture seule | Compare deux versions de spécification pour repérer ajouts, suppressions et ruptures de compatibilité |
| `api_export_curl` | Lecture seule | Exporte des commandes `curl` en masquant automatiquement `Authorization`, `X-API-Key` et `Cookie` |

## Configuration

| Clé | Type | Défaut | Description |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Active ou désactive l'instance du plugin `perrylink-api-lab` |
| `readOnly` | `boolean` | `true` | Bloque `POST`/`PUT`/`PATCH`/`DELETE` et `mutation` GraphQL par défaut ; même à `false`, impose `ctx.approval` Fail-Closed |
| `allowedDomains` | `string[]` | `[]` | Liste blanche des domaines autorisés pour `api_request` (recommandé de limiter aux hôtes de test/préproduction) |
| `maxSummaryBytes` | `number` | `8192` | Budget maximal en octets pour les résultats de recherche et résumés de schémas |

Voir [docs/configuration.md](docs/configuration.md) pour la référence complète des paramètres.

## Développement et licence

```bash
# Exécuter typecheck, build, tests, contrôle statique G1-G8 et synchronisation des 11 README
pnpm run check

# Exécuter uniquement la vérification de synchronisation des 11 README
pnpm run check:readmes
```

- **Prérequis** : Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Permissions déclarées** : `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **Licence** : [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
