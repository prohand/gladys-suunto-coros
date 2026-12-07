# Suunto / COROS

Workouts, sleep and activity from your Suunto and COROS sports watches in Gladys.

_Séances, sommeil et activité de vos montres de sport Suunto et COROS dans Gladys._

- **Suunto**: the official [Suunto Cloud API](https://apizone.suunto.com) (OAuth2, with your own API Zone application).
- **COROS**: the Training Hub web API (COROS e-mail and password).
- One Gladys device per account: last workout, 7-day totals, steps, sleep and resources (Suunto), overnight HRV (COROS).
- Scene triggers _New workout_ and _Account disconnected_, scene actions _Synchronize_ and _Get the last workout_, dashboard widget _Training summary_.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`, latest release), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version, not released yet. Follow the progress in the [issues](https://github.com/prohand/gladys-suunto-coros/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Suunto / COROS** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-suunto-coros · Open in a codespace: https://codespaces.new/prohand/gladys-suunto-coros

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-suunto-coros:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
