<div align="center">

# dsh-api-lab

**DeepSeek Harness를 위한 지연 인덱싱 OpenAPI 3.1 / GraphQL API 워크벤치**

현재 버전 `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `고정 6개 도구` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` PTC 기본 모드 호환) · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL 지연 인덱싱 및 API 디버깅 플러그인
<!-- /automd:compat -->

## 문제와 역할

수백 개의 엔드포인트가 담긴 OpenAPI 또는 GraphQL 스펙을 모두 개별 에이전트 도구로 등록하면 컨텍스트 창이 빠르게 소진되고 오호출 위험이 커집니다. `dsh-api-lab`은 **로컬 지연 인덱스**를 통해 고정 **6개 도구**만 노출하여, 에이전트가 필요할 때만 엔드포인트를 검색·조회·비교하고 기본 `readOnly: true` 보안 경계 안에서 요청을 실행하도록 돕습니다.

- **컨텍스트 비대화 제로**: OpenAPI 3.1, GraphQL SDL(다중 행 인자 및 삼중 따옴표 docstring 지원), Postman v2.0/v2.1 및 Insomnia v4 컬렉션 직접 가져오기를 지원합니다.
- **평문 비밀 노출 제로**: 인증 헤더는 `dsh-keyseam`(`perrylinkSecret`)을 통해 호스트 측에서 주입되며, 컬렉션 가져오기 시 `req.auth`·쿼리 비밀·민감 헤더를 `${credential:REF}`로 자동 치환하고 `api_export_curl`은 민감 헤더를 자동 마스킹합니다.
- **심층 방어 실행 게이트**: `api_request`는 리디렉션 홉마다 DNS 해석 SSRF 검증(`assertSafeApiUrlWithDns`)과 교차 출처 자격 증명 헤더 제거를 수행하며, 쓰기 요청 및 GraphQL `mutation`은 Fail-Closed `ctx.approval`을 강제합니다.

## 아키텍처 및 데이터 흐름

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab 지연 인덱싱 API 워크벤치 아키텍처" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **스펙 가져오기 및 파싱**: `api_register_spec`이 OpenAPI 3.1, GraphQL 또는 Postman/Insomnia 컬렉션을 파싱하며 재귀 깊이(32), 엔드포인트 수(2000) 상한과 `__proto__`/`constructor`/`prototype` 프로토타입 오염 방어를 적용합니다.
2. **온디맨드 검색 및 스키마 요약**: `api_search_endpoints`, `api_get_endpoint_schema`, `api_diff_specs`가 `maxSummaryBytes` 한도 내에서 핵심 요약만 반환합니다.
3. **SSRF 및 승인 게이트**: `api_request`가 `allowedDomains`, 홉별 DNS SSRF 검증, 교차 출처 자격 증명 제거, `readOnly` / Fail-Closed `ctx.approval`을 순차 검증합니다.
4. **안전한 실행 및 마스킹 내보내기**: `dsh-keyseam`으로 호스트 측 인증을 주입해 호출하거나 `api_export_curl`로 자동 마스킹된 `curl` 명령을 내보냅니다.

## 빠른 시작

### 1. 플러그인 설치

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. 프로필에 `cordis.patch.yml` 마운트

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

### 3. 읽기 전용 동작 확인

세션에서 다음과 같이 요청해 보세요:
> `api_register_spec`으로 `./openapi.yaml`을 등록하고, `/users` 관련 엔드포인트를 검색한 뒤 `api_export_curl`로 마스킹된 `curl` 명령을 내보내 줘.

인증 헤더가 필요한 API는 `dsh-keyseam`에 자격 증명 슬롯을 설정해 연동할 수 있습니다(공개 스펙은 인증 없이 바로 사용 가능).

## 핵심 기능 및 보안 경계

| 도구명 | 권한 수준 | 용도 및 보안 강화 |
| :--- | :--- | :--- |
| `api_register_spec` | 로컬 인덱스 | OpenAPI 3.1 / GraphQL / Postman / Insomnia 파싱 및 캐싱; 프로토타입 오염 방지와 깊이 32·엔드포인트 2000 상한 적용 |
| `api_search_endpoints` | 읽기 전용 | 키워드, 메서드, 경로로 로컬 지연 인덱스 검색 |
| `api_get_endpoint_schema` | 읽기 전용 | `$ref`를 안전하게 역참조해 `maxSummaryBytes` 내에서 단일 엔드포인트 스키마 반환 |
| `api_request` | 읽기 / 승인 쓰기 | 홉별 `assertSafeApiUrlWithDns` SSRF 검증 + 교차 출처 자격 증명 제거 + `dsh-keyseam` 주입 + Fail-Closed `ctx.approval` |
| `api_diff_specs` | 읽기 전용 | 두 버전의 API 스펙을 비교해 추가·삭제·호환성 깨짐 변경 탐지 |
| `api_export_curl` | 읽기 전용 | `Authorization`, `X-API-Key`, `Cookie`가 자동 마스킹된 `curl` 명령 생성 |

## 설정

| 키 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | `perrylink-api-lab` 플러그인 인스턴스 활성화 여부 |
| `readOnly` | `boolean` | `true` | 기본값에서 `POST`/`PUT`/`PATCH`/`DELETE` 및 GraphQL `mutation` 차단; `false`에서도 Fail-Closed `ctx.approval` 강제 |
| `allowedDomains` | `string[]` | `[]` | `api_request`에 허용할 도메인 화이트리스트(테스트/스테이징 호스트만 지정 권장) |
| `maxSummaryBytes` | `number` | `8192` | 엔드포인트 검색 및 스키마 요약 응답의 최대 바이트 상한 |

전체 도구 파라미터 및 설정 레퍼런스는 [docs/configuration.md](docs/configuration.md)를 참고하세요.

## 개발 및 라이선스

```bash
# 타입 검사, 빌드, 단위 테스트, G1-G8 정적 게이트, 11개 언어 README 동기화 검사
pnpm run check

# 11개 언어 README 동기화 검사만 실행
pnpm run check:readmes
```

- **요구 사항**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **선언 권한**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **라이선스**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
