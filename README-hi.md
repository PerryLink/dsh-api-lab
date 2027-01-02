<div align="center">

# dsh-api-lab

**DeepSeek Harness के लिए लेज़ी-इंडेक्स्ड OpenAPI 3.1 / GraphQL API वर्कबेंच**

वर्तमान संस्करण `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 Fixed Tools` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` PTC डिफ़ॉल्ट मोड के अनुकूल) · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL लेज़ी-इंडेक्स और API डिबगिंग प्लगइन
<!-- /automd:compat -->

## समस्या और उद्देश्य

सैकड़ों एंडपॉइंट्स वाले OpenAPI या GraphQL स्पेसिफिकेशन को सीधे अलग-अलग एजेंट टूल्स के रूप में पंजीकृत करने से कॉन्टेक्स्ट विंडो भर जाती है और अनचाहे कॉल्स का जोखिम बढ़ता है। `dsh-api-lab` **लोकल लेज़ी इंडेक्स** के ज़रिए केवल **6 निश्चित टूल्स** उपलब्ध कराता है, जिससे एजेंट ज़रूरत के अनुसार एंडपॉइंट खोज सकें, स्कीमा देख सकें, वर्ज़न तुलना कर सकें और डिफ़ॉल्ट `readOnly: true` सुरक्षा के साथ अनुरोध भेज सकें।

- **शून्य टूल-ब्लोट**: OpenAPI 3.1, GraphQL SDL (मल्टी-लाइन आर्ग्युमेंट्स व ट्रिपल-कोटेड डॉकस्ट्रिंग सहित), और Postman v2.0/v2.1 व Insomnia v4 कलेक्शन का सीधा इम्पोर्ट।
- **शून्य प्लेनटेक्स्ट सीक्रेट्स**: ऑथ हेडर `dsh-keyseam` (`perrylinkSecret`) के माध्यम से होस्ट-साइड इंजेक्ट होते हैं; इम्पोर्टर `req.auth`, क्वेरी सीक्रेट्स व संवेदनशील हेडर को `${credential:REF}` में बदल देता है और `api_export_curl` संवेदनशील हेडर स्वतः छुपा देता है।
- **बहु-स्तरीय सुरक्षा गेट**: `api_request` प्रत्येक रीडायरेक्ट हॉप पर DNS-आधारित SSRF जाँच (`assertSafeApiUrlWithDns`) करता है, क्रॉस-ऑरिजिन रीडायरेक्ट पर क्रेडेंशियल हेडर हटाता है, और सभी राइट / GraphQL `mutation` कॉल्स के लिए Fail-Closed `ctx.approval` अनिवार्य करता है।

## आर्किटेक्चर और डेटा प्रवाह

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab लेज़ी-इंडेक्स्ड API वर्कबेंच आर्किटेक्चर" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **स्पेक इम्पोर्ट और पार्सिंग**: `api_register_spec` OpenAPI 3.1, GraphQL या Postman/Insomnia कलेक्शन को पार्स करता है; इसमें रिकर्शन डेप्थ (32), एंडपॉइंट सीमा (2000) और `__proto__`/`constructor`/`prototype` प्रोटोटाइप-पॉल्यूशन सुरक्षा शामिल है।
2. **ऑन-डिमांड खोज और स्कीमा सारांश**: `api_search_endpoints`, `api_get_endpoint_schema` और `api_diff_specs` `maxSummaryBytes` सीमा के भीतर संक्षिप्त विवरण लौटाते हैं।
3. **SSRF और अनुमोदन गेट**: `api_request` क्रमशः `allowedDomains`, प्रति-हॉप DNS SSRF जाँच, क्रॉस-ऑरिजिन क्रेडेंशियल स्ट्रिपिंग और `readOnly` / Fail-Closed `ctx.approval` लागू करता है।
4. **सुरक्षित निष्पादन और रिडैक्टेड एक्सपोर्ट**: `dsh-keyseam` से होस्ट-साइड क्रेडेंशियल इंजेक्ट कर अनुरोध भेजता है या `api_export_curl` से सुरक्षित `curl` कमांड एक्सपोर्ट करता है।

## त्वरित शुरुआत

### 1. प्लगइन इंस्टॉल करें

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. प्रोफ़ाइल में `cordis.patch.yml` जोड़ें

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

### 3. रीड-ओनली जाँच चलाएँ

सत्र में आज़माएँ:
> `api_register_spec` से `./openapi.yaml` इम्पोर्ट करें, सभी `/users` एंडपॉइंट खोजें और `api_export_curl` से रिडैक्टेड `curl` कमांड एक्सपोर्ट करें।

ऑथेंटिकेटेड APIs के लिए `dsh-keyseam` में क्रेडेंशियल स्लॉट कॉन्फ़िगर करें (पब्लिक स्पेक्स बिना क्रेडेंशियल के सीधे काम करते हैं)।

## मुख्य क्षमताएँ और सुरक्षा सीमाएँ

| टूल नाम | अनुमति स्तर | उद्देश्य और सुरक्षा सुदृढ़ीकरण |
| :--- | :--- | :--- |
| `api_register_spec` | लोकल इंडेक्स | OpenAPI 3.1 / GraphQL / Postman / Insomnia पार्स व कैश; प्रोटोटाइप-पॉल्यूशन सुरक्षा, डेप्थ 32 व 2000 एंडपॉइंट सीमा |
| `api_search_endpoints` | रीड-ओनली | कीवर्ड, HTTP मेथड या पाथ से लोकल लेज़ी इंडेक्स खोजें |
| `api_get_endpoint_schema` | रीड-ओनली | `$ref` सुरक्षित रूप से हल कर `maxSummaryBytes` के भीतर एकल एंडपॉइंट स्कीमा लौटाएँ |
| `api_request` | रीड-ओनली / अनुमोदित राइट | प्रति-हॉप `assertSafeApiUrlWithDns` SSRF जाँच + क्रॉस-ऑरिजिन ऑथ स्ट्रिपिंग + `dsh-keyseam` इंजेक्शन + Fail-Closed `ctx.approval` |
| `api_diff_specs` | रीड-ओनली | दो स्पेक वर्ज़नों की तुलना कर नए, हटाए गए व ब्रेकिंग बदलाव दिखाएँ |
| `api_export_curl` | रीड-ओनली | `Authorization`, `X-API-Key` और `Cookie` स्वतः रिडैक्ट कर `curl` कमांड एक्सपोर्ट करें |

## कॉन्फ़िगरेशन

| कुंजी | प्रकार | डिफ़ॉल्ट | विवरण |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | `perrylink-api-lab` प्लगइन इंस्टेंस सक्षम या अक्षम करें |
| `readOnly` | `boolean` | `true` | डिफ़ॉल्ट रूप से `POST`/`PUT`/`PATCH`/`DELETE` व GraphQL `mutation` अवरुद्ध करता है; `false` पर भी Fail-Closed `ctx.approval` अनिवार्य |
| `allowedDomains` | `string[]` | `[]` | `api_request` के लिए अनुमत डोमेन सूची (केवल टेस्ट या स्टेजिंग होस्ट रखने की अनुशंसा) |
| `maxSummaryBytes` | `number` | `8192` | एंडपॉइंट खोज और स्कीमा सारांश आउटपुट के लिए अधिकतम बाइट सीमा |

संपूर्ण टूल पैरामीटर और संदर्भ के लिए [docs/configuration.md](docs/configuration.md) देखें।

## विकास और लाइसेंस

```bash
# टाइपचेक, बिल्ड, टेस्ट, G1-G8 स्टैटिक गेट और 11-भाषा README सिंक जाँच चलाएँ
pnpm run check

# केवल 11-भाषा README सिंक जाँच चलाएँ
pnpm run check:readmes
```

- **आवश्यकताएँ**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **घोषित अनुमतियाँ**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **लाइसेंस**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
