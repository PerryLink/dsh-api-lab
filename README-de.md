<div align="center">

# dsh-api-lab

**Lazy-indizierte OpenAPI-3.1- & GraphQL-API-Workbench für DeepSeek Harness**

Aktuelle Version `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 feste Tools` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (kompatibel mit dem PTC-Standardmodus in `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Lazy-indizierte OpenAPI-3.1- / GraphQL-API-Workbench
<!-- /automd:compat -->

## Problem und Positionierung

Das direkte Registrieren hunderter OpenAPI- oder GraphQL-Endpunkte als einzelne Agenten-Tools sprengt das Kontextfenster und begünstigt Fehlaufrufe. `dsh-api-lab` nutzt einen **lokalen Lazy-Index** mit genau **6 festen Tools**, sodass Agenten Endpunkte bedarfsgerecht suchen, einzelne Schemas prüfen, Versionen vergleichen und Anfragen standardmäßig mit `readOnly: true` sicher ausführen können.

- **Kein Tool-Bloat**: Indiziert OpenAPI 3.1, GraphQL SDL (inkl. mehrzeiliger Argumente und Triple-Quote-Docstrings) und importiert Postman-v2.0/v2.1- sowie Insomnia-v4-Sammlungen direkt.
- **Keine Klartext-Geheimnisse**: Auth-Header werden hostseitig über `dsh-keyseam` (`perrylinkSecret`) injiziert; Importer ersetzen `req.auth`, Query-Secrets und sensible Header durch `${credential:REF}`, und `api_export_curl` schwärzt sensible Header automatisch.
- **Mehrstufiges Sicherheits-Gate**: `api_request` prüft SSRF mit DNS-Auflösung pro Redirect-Hop (`assertSafeApiUrlWithDns`), entfernt Zugangsdaten bei Cross-Origin-Weiterleitungen und erzwingt Fail-Closed `ctx.approval` für schreibende HTTP-/GraphQL-Aufrufe.

## Architektur und Datenfluss

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab Lazy-Index API-Workbench-Architektur" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Spezifikations-Import & Parsing**: `api_register_spec` parst OpenAPI 3.1, GraphQL oder Postman/Insomnia mit Rekursionstiefen- (32) und Endpunktlimit (2000) sowie Schutz vor Prototype-Pollution (`__proto__`/`constructor`/`prototype`).
2. **On-Demand-Suche & Schema-Kurzfassungen**: `api_search_endpoints`, `api_get_endpoint_schema` und `api_diff_specs` liefern kompakte Ausgaben im Rahmen von `maxSummaryBytes`.
3. **SSRF- & Freigabe-Gate**: `api_request` prüft `allowedDomains`, DNS-SSRF pro Hop, Cross-Origin-Auth-Stripping sowie `readOnly` / Fail-Closed `ctx.approval`.
4. **Sichere Ausführung & geschwärzter Export**: Injiziert echte Zugangsdaten hostseitig über `dsh-keyseam` oder exportiert geschwärzte Befehle über `api_export_curl`.

## Schnellstart

### 1. Plugin installieren

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. `cordis.patch.yml` im Profil einbinden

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

### 3. Nur-Lese-Funktionstest ausführen

In der Sitzung testen:
> Importiere `./openapi.yaml` mit `api_register_spec`, suche alle `/users`-Endpunkte und exportiere einen geschwärzten `curl`-Befehl mit `api_export_curl`.

Für authentifizierte APIs hinterlegst du Credential-Slots in `dsh-keyseam` (öffentliche Spezifikationen funktionieren lokal ohne Zugangsdaten).

## Funktionen und Sicherheitsgrenzen

| Tool | Berechtigungsstufe | Zweck & Sicherheits-Hardening |
| :--- | :--- | :--- |
| `api_register_spec` | Lokaler Index | Parst und cached OpenAPI 3.1 / GraphQL / Postman / Insomnia; geschützt gegen Prototype-Pollution mit Tiefe 32 und max. 2000 Endpunkten |
| `api_search_endpoints` | Nur Lesen | Durchsucht indizierte Endpunkte nach Stichwort, HTTP-Methode oder Pfad |
| `api_get_endpoint_schema` | Nur Lesen | Löst `$ref` sicher auf und liefert das Einzelendpunkt-Schema innerhalb von `maxSummaryBytes` |
| `api_request` | Lesen / Freigegebenes Schreiben | Hop-weise `assertSafeApiUrlWithDns`-SSRF-Prüfung + Cross-Origin-Auth-Stripping + `dsh-keyseam`-Injektion + Fail-Closed `ctx.approval` |
| `api_diff_specs` | Nur Lesen | Vergleicht zwei Spezifikationsversionen auf Ergänzungen, Entfernungen und Breaking Changes |
| `api_export_curl` | Nur Lesen | Exportiert `curl`-Befehle mit automatisch geschwärzten `Authorization`-, `X-API-Key`- und `Cookie`-Headern |

## Konfiguration

| Schlüssel | Typ | Standard | Beschreibung |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Aktiviert oder deaktiviert die Plugin-Instanz `perrylink-api-lab` |
| `readOnly` | `boolean` | `true` | Blockiert standardmäßig `POST`/`PUT`/`PATCH`/`DELETE` und GraphQL-`mutation`; auch bei `false` bleibt Fail-Closed `ctx.approval` aktiv |
| `allowedDomains` | `string[]` | `[]` | Domain-Allowlist für `api_request` (empfohlen: nur Test- oder Staging-Hosts) |
| `maxSummaryBytes` | `number` | `8192` | Maximales Byte-Budget für Endpunktsuche und Schema-Zusammenfassungen |

Vollständige Tool-Parameter und Referenz siehe [docs/configuration.md](docs/configuration.md).

## Entwicklung und Lizenz

```bash
# Typecheck, Build, Tests, G1-G8-Static-Gate und 11-Sprachen-README-Sync prüfen
pnpm run check

# Nur 11-Sprachen-README-Sync prüfen
pnpm run check:readmes
```

- **Voraussetzungen**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Deklarierte Berechtigungen**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **Lizenz**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
