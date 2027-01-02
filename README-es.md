<div align="center">

# dsh-api-lab

**Banco de pruebas de API OpenAPI 3.1 y GraphQL con indexación diferida para DeepSeek Harness**

Versión actual `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 herramientas fijas` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (compatible con modo PTC predeterminado en `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Banco de pruebas OpenAPI 3.1 / GraphQL con indexación diferida
<!-- /automd:compat -->

## Problema y propósito

Registrar cientos de endpoints OpenAPI o GraphQL como herramientas individuales del agente satura la ventana de contexto y favorece invocaciones accidentales. `dsh-api-lab` utiliza un **índice diferido local** que expone solo **6 herramientas fijas**, permitiendo buscar endpoints bajo demanda, consultar esquemas individuales, comparar versiones y ejecutar peticiones seguras con `readOnly: true` por defecto.

- **Sin sobrecarga de herramientas**: Indexa OpenAPI 3.1, GraphQL SDL (incluyendo argumentos multilínea y docstrings con comillas triples) e importa directamente colecciones de Postman v2.0/v2.1 e Insomnia v4.
- **Cero secretos en texto plano**: Las cabeceras de autenticación se inyectan en el host mediante `dsh-keyseam` (`perrylinkSecret`); los importadores sustituyen `req.auth`, parámetros secretos y cabeceras sensibles por `${credential:REF}`, y `api_export_curl` enmascara automáticamente las cabeceras sensibles.
- **Compuerta de seguridad en profundidad**: `api_request` valida SSRF con resolución DNS en cada salto de redirección (`assertSafeApiUrlWithDns`), elimina cabeceras de credenciales al redirigir entre orígenes distintos y protege las escrituras HTTP/GraphQL tras `ctx.approval` en modo Fail-Closed.

## Arquitectura y flujo de datos

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="Arquitectura de dsh-api-lab con indexación diferida" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Ingesta y análisis de especificaciones**: `api_register_spec` analiza OpenAPI 3.1, GraphQL o colecciones de Postman/Insomnia con límites de recursión (32) y endpoints (2000) además de protección contra contaminación de prototipos (`__proto__`/`constructor`/`prototype`).
2. **Búsqueda bajo demanda y resúmenes**: `api_search_endpoints`, `api_get_endpoint_schema` y `api_diff_specs` devuelven resúmenes acotados por `maxSummaryBytes`.
3. **Compuerta SSRF y de aprobación**: `api_request` aplica `allowedDomains`, verificación DNS SSRF por salto, eliminación de credenciales en redirecciones cross-origin y `readOnly` / `ctx.approval` Fail-Closed.
4. **Ejecución segura y exportación censurada**: Inyecta credenciales reales desde el host vía `dsh-keyseam`, o exporta comandos censurados con `api_export_curl`.

## Inicio rápido

### 1. Instalar el plugin

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. Montar `cordis.patch.yml` en tu perfil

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

### 3. Ejecutar una prueba de solo lectura

Prueba en tu sesión:
> Usa `api_register_spec` para importar `./openapi.yaml`, busca todos los endpoints `/users` y exporta un comando `curl` censurado con `api_export_curl`.

Para APIs autenticadas, configura ranuras de credenciales en `dsh-keyseam` (las especificaciones públicas funcionan localmente sin credenciales).

## Capacidades y límites de seguridad

| Herramienta | Nivel de permiso | Propósito y endurecimiento de seguridad |
| :--- | :--- | :--- |
| `api_register_spec` | Índice local | Analiza y almacena en caché OpenAPI 3.1 / GraphQL / Postman / Insomnia; protegido contra contaminación de prototipos con topes de profundidad 32 y 2000 endpoints |
| `api_search_endpoints` | Solo lectura | Busca endpoints indexados por palabra clave, método HTTP o ruta |
| `api_get_endpoint_schema` | Solo lectura | Resuelve `$ref` de forma segura y devuelve el esquema de un endpoint dentro de `maxSummaryBytes` |
| `api_request` | Lectura / Escritura aprobada | SSRF por salto con `assertSafeApiUrlWithDns` + limpieza de credenciales cross-origin + inyección `dsh-keyseam` + `ctx.approval` Fail-Closed |
| `api_diff_specs` | Solo lectura | Compara dos versiones de especificación para detectar adiciones, eliminaciones y cambios incompatibles |
| `api_export_curl` | Solo lectura | Exporta comandos `curl` censurando automáticamente `Authorization`, `X-API-Key` y `Cookie` |

## Configuración

| Clave | Tipo | Predeterminado | Descripción |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Habilita o deshabilita la instancia del plugin `perrylink-api-lab` |
| `readOnly` | `boolean` | `true` | Bloquea `POST`/`PUT`/`PATCH`/`DELETE` y `mutation` GraphQL por defecto; incluso con `false` exige `ctx.approval` Fail-Closed |
| `allowedDomains` | `string[]` | `[]` | Lista blanca de dominios permitidos para `api_request` (se recomienda limitar a entornos de prueba o staging) |
| `maxSummaryBytes` | `number` | `8192` | Límite máximo en bytes para respuestas de búsqueda de endpoints y resúmenes de esquemas |

Consulta [docs/configuration.md](docs/configuration.md) para ver los parámetros completos de cada herramienta.

## Desarrollo y licencia

```bash
# Ejecutar typecheck, build, pruebas, compuerta estática G1-G8 y sincronización de los 11 README
pnpm run check

# Ejecutar solo la verificación de sincronización de los 11 README
pnpm run check:readmes
```

- **Requisitos**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Permisos declarados**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **Licencia**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
