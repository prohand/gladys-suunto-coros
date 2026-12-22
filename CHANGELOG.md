# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-07

### Added

- First version of the Suunto / COROS integration, created from the Gladys JavaScript template.
- Suunto accounts through the official Suunto Cloud API (OAuth2 "Connect" button, your own API Zone application), read at most every 2 hours (workouts) and 6 hours (daily data) to fit the Developer API quota.
- COROS accounts through the Training Hub (e-mail, password and region), with the session kept across restarts.
- One device per account: last workout (sport, distance, duration, calories, average heart rate), 7-day totals (workouts, distance, training time), steps, active calories, sleep, sleep quality and resources (Suunto), overnight HRV (COROS).
- Scene triggers "New workout" (filter by account and sport) and "Account disconnected".
- Scene actions "Synchronize the watch data" and "Get the last workout".
- Dashboard widget "Training summary" with live tiles, the last workouts and a sync button.
- "Test the connection" button in the configuration, showing the Suunto redirect URI to register.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- SDK `@gladysassistant/integration-sdk` checked at its latest release (0.16.1, already the template version).

### Removed

- The example devices of the template (weather station, switch, light, plug, motion sensor, camera) and the Open-Meteo example driver.

[Unreleased]: https://github.com/prohand/gladys-suunto-coros/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-suunto-coros/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-suunto-coros/releases/tag/v1.1.0
