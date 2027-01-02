<div align="center">

# dsh-api-lab

**Среда отладки API OpenAPI 3.1 и GraphQL с ленивой индексацией для DeepSeek Harness**

Текущая версия `v0.2.2` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 фиксированных инструментов` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · **Русский**

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (совместим с режимом PTC по умолчанию в `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Среда отладки OpenAPI 3.1 / GraphQL с ленивой индексацией
<!-- /automd:compat -->

## Проблема и назначение

Регистрация сотен эндпоинтов OpenAPI или GraphQL как отдельных инструментов агента мгновенно переполняет контекстное окно и повышает риск случайных вызовов. `dsh-api-lab` использует **локальный ленивый индекс** и предоставляет ровно **6 фиксированных инструментов**, позволяя искать эндпоинты по запросу, просматривать отдельные схемы, сравнивать версии и безопасно выполнять запросы при `readOnly: true` по умолчанию.

- **Без раздувания инструментов**: Индексирует OpenAPI 3.1, GraphQL SDL (включая многострочные аргументы и тройные кавычки docstring) и напрямую импортирует коллекции Postman v2.0/v2.1 и Insomnia v4.
- **Никаких секретов в открытом виде**: Заголовки авторизации подставляются на стороне хоста через `dsh-keyseam` (`perrylinkSecret`); импортёры заменяют `req.auth`, секреты в query-параметрах и чувствительные заголовки на `${credential:REF}`, а `api_export_curl` автоматически маскирует секреты.
- **Многоуровневый шлюз безопасности**: `api_request` выполняет SSRF-проверку с DNS-резолвингом на каждом шаге редиректа (`assertSafeApiUrlWithDns`), удаляет заголовки учётных данных при кросс-доменных редиректах и пропускает любые изменяющие HTTP/GraphQL-запросы через Fail-Closed `ctx.approval`.

## Архитектура и поток данных

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="Архитектура dsh-api-lab с ленивой индексацией" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Импорт и разбор спецификаций**: `api_register_spec` разбирает OpenAPI 3.1, GraphQL или коллекции Postman/Insomnia с лимитами глубины рекурсии (32) и числа эндпоинтов (2000), а также защитой от prototype pollution (`__proto__`/`constructor`/`prototype`).
2. **Поиск по запросу и сводки схем**: `api_search_endpoints`, `api_get_endpoint_schema` и `api_diff_specs` возвращают компактные сводки в пределах `maxSummaryBytes`.
3. **Шлюз SSRF и подтверждений**: `api_request` проверяет `allowedDomains`, DNS-SSRF на каждом переходе, очистку учётных данных при кросс-доменном редиректе и `readOnly` / Fail-Closed `ctx.approval`.
4. **Безопасное выполнение и маскированный экспорт**: Подставляет реальные учётные данные на стороне хоста через `dsh-keyseam` либо экспортирует безопасные команды через `api_export_curl`.

## Быстрый старт

### 1. Установите плагин

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. Подключите `cordis.patch.yml` в профиле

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

### 3. Выполните проверку в режиме только чтения

Попробуйте в сессии:
> Используй `api_register_spec` для импорта `./openapi.yaml`, найди все эндпоинты `/users` и экспортируй маскированную команду `curl` через `api_export_curl`.

Для API с авторизацией настройте слоты учётных данных в `dsh-keyseam` (публичные спецификации работают локально без авторизации).

## Возможности и границы безопасности

| Инструмент | Уровень прав | Назначение и меры безопасности |
| :--- | :--- | :--- |
| `api_register_spec` | Локальный индекс | Разбор и кэширование OpenAPI 3.1 / GraphQL / Postman / Insomnia; защита от prototype pollution, лимит глубины 32 и 2000 эндпоинтов |
| `api_search_endpoints` | Только чтение | Поиск индексированных эндпоинтов по ключевому слову, HTTP-методу или пути |
| `api_get_endpoint_schema` | Только чтение | Безопасное разыменование `$ref` и выдача схемы одного эндпоинта в рамках `maxSummaryBytes` |
| `api_request` | Чтение / Запись с одобрением | Проверка `assertSafeApiUrlWithDns` на каждом редиректе + очистка кросс-доменной авторизации + инъекция `dsh-keyseam` + Fail-Closed `ctx.approval` |
| `api_diff_specs` | Только чтение | Сравнение двух версий спецификации для выявления добавлений, удалений и ломающих изменений |
| `api_export_curl` | Только чтение | Экспорт команд `curl` с автоматическим маскированием `Authorization`, `X-API-Key` и `Cookie` |

## Конфигурация

| Ключ | Тип | По умолчанию | Описание |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Включает или отключает экземпляр плагина `perrylink-api-lab` |
| `readOnly` | `boolean` | `true` | По умолчанию блокирует `POST`/`PUT`/`PATCH`/`DELETE` и GraphQL `mutation`; даже при `false` требует Fail-Closed `ctx.approval` |
| `allowedDomains` | `string[]` | `[]` | Белый список доменов для `api_request` (рекомендуется ограничить тестовыми или staging-хостами) |
| `maxSummaryBytes` | `number` | `8192` | Максимальный объём в байтах для ответов поиска эндпоинтов и сводок схем |

Полный справочник параметров инструментов см. в [docs/configuration.md](docs/configuration.md).

## Разработка и лицензия

```bash
# Проверка типов, сборка, тесты, статические проверки G1-G8 и синхронизация 11 README
pnpm run check

# Только проверка синхронизации 11 README
pnpm run check:readmes
```

- **Требования**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Заявленные права**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **Лицензия**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
