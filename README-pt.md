<div align="center">

# dsh-api-lab

**Bancada de APIs OpenAPI 3.1 e GraphQL com indexação sob demanda para DeepSeek Harness**

Versão atual `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 ferramentas fixas` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (compatível com modo padrão PTC em `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Bancada OpenAPI 3.1 / GraphQL com indexação sob demanda
<!-- /automd:compat -->

## Problema e objetivo

Registrar centenas de endpoints OpenAPI ou GraphQL como ferramentas individuais do agente estoura a janela de contexto e aumenta o risco de chamadas indevidas. O `dsh-api-lab` utiliza um **índice local sob demanda** que expõe apenas **6 ferramentas fixas**, permitindo buscar endpoints, inspecionar schemas individuais, comparar versões e executar requisições protegidas com `readOnly: true` por padrão.

- **Zero inchaço de ferramentas**: Indexa OpenAPI 3.1, GraphQL SDL (com argumentos multilinha e docstrings com aspas triplas) e importa diretamente coleções Postman v2.0/v2.1 e Insomnia v4.
- **Zero segredos em texto plano**: Cabeçalhos de autenticação são injetados no host via `dsh-keyseam` (`perrylinkSecret`); os importadores convertem `req.auth`, parâmetros secretos e cabeçalhos sensíveis em `${credential:REF}`, e `api_export_curl` redige automaticamente cabeçalhos sensíveis.
- **Barreira de segurança em camadas**: `api_request` executa proteção SSRF com resolução DNS a cada salto de redirecionamento (`assertSafeApiUrlWithDns`), remove credenciais em redirecionamentos cross-origin e exige `ctx.approval` Fail-Closed para escritas HTTP/GraphQL.

## Arquitetura e fluxo de dados

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="Arquitetura do dsh-api-lab com indexação sob demanda" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Ingestão e análise de especificações**: `api_register_spec` analisa OpenAPI 3.1, GraphQL ou coleções Postman/Insomnia com limites de profundidade (32) e endpoints (2000), além de defesa contra poluição de protótipo (`__proto__`/`constructor`/`prototype`).
2. **Busca sob demanda e resumos**: `api_search_endpoints`, `api_get_endpoint_schema` e `api_diff_specs` retornam resumos limitados por `maxSummaryBytes`.
3. **Barreira SSRF e aprovação**: `api_request` valida `allowedDomains`, SSRF por salto via DNS, remoção de credenciais cross-origin e `readOnly` / `ctx.approval` Fail-Closed.
4. **Execução segura e exportação redigida**: Injeta credenciais reais no host via `dsh-keyseam` ou exporta comandos seguros com `api_export_curl`.

## Início rápido

### 1. Instalar o plugin

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. Montar `cordis.patch.yml` no seu perfil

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

### 3. Executar um teste somente leitura

Experimente na sua sessão:
> Use `api_register_spec` para importar `./openapi.yaml`, pesquise todos os endpoints `/users` e exporte um comando `curl` redigido com `api_export_curl`.

Para APIs autenticadas, configure slots de credenciais no `dsh-keyseam` (especificações públicas funcionam localmente sem credenciais).

## Capacidades e limites de segurança

| Ferramenta | Nível de permissão | Finalidade e endurecimento de segurança |
| :--- | :--- | :--- |
| `api_register_spec` | Índice local | Analisa e armazena em cache OpenAPI 3.1 / GraphQL / Postman / Insomnia; protegido contra poluição de protótipo com limites de profundidade 32 e 2000 endpoints |
| `api_search_endpoints` | Somente leitura | Pesquisa endpoints indexados por palavra-chave, método HTTP ou caminho |
| `api_get_endpoint_schema` | Somente leitura | Resolve `$ref` com segurança e retorna o schema de um endpoint respeitando `maxSummaryBytes` |
| `api_request` | Leitura / Escrita aprovada | SSRF por salto via `assertSafeApiUrlWithDns` + remoção de credenciais cross-origin + injeção `dsh-keyseam` + `ctx.approval` Fail-Closed |
| `api_diff_specs` | Somente leitura | Compara duas versões de especificação para identificar adições, remoções e mudanças incompatíveis |
| `api_export_curl` | Somente leitura | Exporta comandos `curl` redigindo automaticamente `Authorization`, `X-API-Key` e `Cookie` |

## Configuração

| Chave | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Ativa ou desativa a instância do plugin `perrylink-api-lab` |
| `readOnly` | `boolean` | `true` | Bloqueia `POST`/`PUT`/`PATCH`/`DELETE` e `mutation` GraphQL por padrão; mesmo com `false` exige `ctx.approval` Fail-Closed |
| `allowedDomains` | `string[]` | `[]` | Lista de domínios permitidos para `api_request` (recomenda-se restringir a ambientes de teste ou homologação) |
| `maxSummaryBytes` | `number` | `8192` | Orçamento máximo em bytes para respostas de busca de endpoints e resumos de schema |

Veja [docs/configuration.md](docs/configuration.md) para referência completa dos parâmetros das ferramentas.

## Desenvolvimento e licença

```bash
# Executar typecheck, build, testes, gate estático G1-G8 e sincronização dos 11 READMEs
pnpm run check

# Executar apenas a verificação de sincronização dos 11 READMEs
pnpm run check:readmes
```

- **Requisitos**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Permissões declaradas**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **Licença**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
