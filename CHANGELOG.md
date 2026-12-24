# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-24

### Security

- Runtime dependency `ws` updated to 8.23.4 (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded automatic pong replies).

## [1.1.0] - 2026-12-01

### Added

- Harvia saunas of a MyHarvia account (Xenio WiFi controllers), through the MyHarvia cloud: on/off, light, cabin temperature, target temperature, "target reached" and door sensors.
- Cloud login written with `node:crypto` only (Cognito SRP), with token renewal.
- Scene triggers _Sauna started_, _Sauna ready_ and _Sauna stopped_; scene actions _Start a sauna_ and _Stop a sauna_; dashboard widget _Saunas_.
- "Test the connection" button in the configuration.
- Manifest, documentation and cover in English, French, German and Spanish.

### Changed

- `@gladysassistant/integration-sdk` checked against the latest release (0.16.1): no upgrade needed.

### Removed

- The demo devices, weather provider and demo scene entries of the template.

[Unreleased]: https://github.com/gboulvin/gladys-harvia/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/gboulvin/gladys-harvia/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/gboulvin/gladys-harvia/releases/tag/v1.1.0
