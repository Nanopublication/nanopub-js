# Changelog

## [0.8.0](https://github.com/Nanopublication/nanopub-js/compare/v0.7.1...v0.8.0) (2026-12-16)


### Features

* **validate:** implement validate() and run it in sign() and publish() ([#151](https://github.com/Nanopublication/nanopub-js/issues/151)) ([9247cbc](https://github.com/Nanopublication/nanopub-js/commit/9247cbcd3a69294d2a2b300a96b0e9edba1e4e3f))


### Bug Fixes

* **nanopub:** sign fromRdf() nanopubs on publish and keep their URI ([#150](https://github.com/Nanopublication/nanopub-js/issues/150)) ([147062d](https://github.com/Nanopublication/nanopub-js/commit/147062d07752f800506e2b5b98e4279297dceb20))

## [0.7.1](https://github.com/Nanopublication/nanopub-js/compare/v0.7.0...v0.7.1) (2026-12-07)


### Bug Fixes

* **client:** throw on malformed SPARQL instead of returning [] ([#138](https://github.com/Nanopublication/nanopub-js/issues/138)) ([dfeedcb](https://github.com/Nanopublication/nanopub-js/commit/dfeedcb51ca81483b7954dc19916a9f9c6faccd0))

## [0.7.0](https://github.com/Nanopublication/nanopub-js/compare/v0.6.0...v0.7.0) (2026-11-09)


### Features

* **intro:** type the agent as a software agent, bot or tool ([#121](https://github.com/Nanopublication/nanopub-js/issues/121)) ([dcf86d3](https://github.com/Nanopublication/nanopub-js/commit/dcf86d35c54b034d4986bd8e656a61cbd56cc569))
* **sign:** add dct:created when signing a nanopub without a timestamp ([#120](https://github.com/Nanopublication/nanopub-js/issues/120)) ([328c4a1](https://github.com/Nanopublication/nanopub-js/commit/328c4a1dccd4266c07f6d17a0abcc4c719c9f02d))


### Bug Fixes

* run typescript-eslint on TypeScript 6 and fix lint and type errors ([136da48](https://github.com/Nanopublication/nanopub-js/commit/136da481bd6bdbea081a59d989e7eabb98c4e3a4))

## [0.6.0](https://github.com/Nanopublication/nanopub-js/compare/v0.5.0...v0.6.0) (2026-10-20)


### Features

* **serialize:** keep extra prefixes in serialized and signed nanopubs ([#110](https://github.com/Nanopublication/nanopub-js/issues/110)) ([a1c9cbd](https://github.com/Nanopublication/nanopub-js/commit/a1c9cbda5687e1d25f67a20d7177e8a7b7d71267))

## [0.5.0](https://github.com/Nanopublication/nanopub-js/compare/v0.4.0...v0.5.0) (2026-10-09)


### ⚠ BREAKING CHANGES

* **build:** keep dependencies external in the browser build and ship a self-contained bundle ([#103](https://github.com/Nanopublication/nanopub-js/issues/103))

### Features

* **build:** keep dependencies external in the browser build and ship a self-contained bundle ([#103](https://github.com/Nanopublication/nanopub-js/issues/103)) ([a52122e](https://github.com/Nanopublication/nanopub-js/commit/a52122e207175df2d4633d593641e162fdd8842b))

## [0.4.0](https://github.com/Nanopublication/nanopub-js/compare/v0.3.2...v0.4.0) (2026-09-24)


### Features

* **sign:** check the signing key against the network before signing and publishing ([#75](https://github.com/Nanopublication/nanopub-js/issues/75)) ([30a7a3e](https://github.com/Nanopublication/nanopub-js/commit/30a7a3e00f098221fc773aa622d4e2a3143a5f68)), closes [#73](https://github.com/Nanopublication/nanopub-js/issues/73)
* **sign:** count an introduction only when signed by a key it declares, and return the introductions ([#84](https://github.com/Nanopublication/nanopub-js/issues/84)) ([a873bf4](https://github.com/Nanopublication/nanopub-js/commit/a873bf4ad829669ba97cfd20103ad6ea6f5d87d4))

## [0.3.2](https://github.com/Nanopublication/nanopub-js/compare/v0.3.1...v0.3.2) (2026-09-15)


### Bug Fixes

* raise the query timeout and restore the dts build on TypeScript 7 ([5ebca8b](https://github.com/Nanopublication/nanopub-js/commit/5ebca8b0bcc2a898be6c84e2994670f0986c1222))

## [0.3.1](https://github.com/Nanopublication/nanopub-js/compare/v0.3.0...v0.3.1) (2026-09-12)


### Bug Fixes

* **build:** bundle Buffer in the browser entry instead of externalizing it ([2ccd691](https://github.com/Nanopublication/nanopub-js/commit/2ccd691f88276d3ac2559f14bec8591658ab0260))

## [0.3.0](https://github.com/Nanopublication/nanopub-js/compare/v0.2.0...v0.3.0) (2026-09-10)


### Features

* build introduction nanopubs with createIntroNanopub ([#57](https://github.com/Nanopublication/nanopub-js/issues/57)) ([358cdcb](https://github.com/Nanopublication/nanopub-js/commit/358cdcb3635e4577b207eb70ad13e87a6bc23da2))


### Bug Fixes

* **sign:** accept PEM-armored and PKCS[#1](https://github.com/Nanopublication/nanopub-js/issues/1) RSA keys ([#49](https://github.com/Nanopublication/nanopub-js/issues/49)) ([0b48580](https://github.com/Nanopublication/nanopub-js/commit/0b48580635689b414db4cdfcde9df863bd7bb5f2)), closes [#45](https://github.com/Nanopublication/nanopub-js/issues/45)

## [0.2.0](https://github.com/Nanopublication/nanopub-js/compare/v0.1.3...v0.2.0) (2026-09-02)


### Features

* reject grlc query nanopublications whose SPARQL doesn't parse ([54cc3f5](https://github.com/Nanopublication/nanopub-js/commit/54cc3f57c2685c1fb746558c3c005d018d2e9cd5)), closes [#41](https://github.com/Nanopublication/nanopub-js/issues/41)
* rotate query endpoints and discover at runtime ([#53](https://github.com/Nanopublication/nanopub-js/issues/53)) ([619167b](https://github.com/Nanopublication/nanopub-js/commit/619167b1ed32251002d6f44df5b70bad72ffb482))

## [0.1.3](https://github.com/Nanopublication/nanopub-js/compare/v0.1.2...v0.1.3) (2026-06-25)


### Bug Fixes

* correct repository URL casing and dependency placement ([684582e](https://github.com/Nanopublication/nanopub-js/commit/684582edd626f58cff479dfde72cb7063fbe2b17))

## [0.1.2](https://github.com/Nanopublication/nanopub-js/compare/v0.1.1...v0.1.2) (2026-06-25)


### Bug Fixes

* Fix swapped text-search endpoint UUIDs in NanopubClient ([ad4d3dc](https://github.com/Nanopublication/nanopub-js/commit/ad4d3dc))
* Handle hash-separator URIs and skip external trusty refs in normalization; remove incorrect escaping from literal normalization ([b1eaf9e](https://github.com/Nanopublication/nanopub-js/commit/b1eaf9e))
* Treat all `purl.org/nanopub/temp/` URIs as placeholders; detect pubinfo graph name dynamically from the Head declaration; stop auto-injecting `dct:creator` and `dct:created` ([49722f8](https://github.com/Nanopublication/nanopub-js/commit/49722f8))
* Compute the correct trusty hash for `~~~ARTIFACTCODE~~~` placeholders in custom-namespace URIs, matching the reference nanopub-java implementation ([5057525](https://github.com/Nanopublication/nanopub-js/commit/5057525))

## [0.1.1](https://github.com/Nanopublication/nanopub-js/compare/v0.1.0...v0.1.1) (2026-03-15)


### Features

* Add native sign and verify, removing the dependency on nanopub-rs ([8bc7bec](https://github.com/Nanopublication/nanopub-js/commit/8bc7bec))
* Add signature and trusty hash verification ([3fbcd2c](https://github.com/Nanopublication/nanopub-js/commit/3fbcd2c))
* Support custom URI signing and re-signing of existing trusty nanopubs ([320e982](https://github.com/Nanopublication/nanopub-js/commit/320e982))
* Support `~~~ARTIFACTCODE~~~` placeholder for custom URIs to avoid collisions ([deaac70](https://github.com/Nanopublication/nanopub-js/commit/deaac70))
* Add separate browser/node entry points to prevent node crypto bundling in the browser ([d5ab101](https://github.com/Nanopublication/nanopub-js/commit/d5ab101))
* Add `detectNanopubBaseUri()` to infer the nanopub base URI before falling back to the default ([09e7392](https://github.com/Nanopublication/nanopub-js/commit/09e7392))


### Bug Fixes

* Rewrite `normalizeDataset` ([5891916](https://github.com/Nanopublication/nanopub-js/commit/5891916))
* Strip stale signature quads on re-sign; skip re-signing when key and orcid are unchanged ([cd3c5cb](https://github.com/Nanopublication/nanopub-js/commit/cd3c5cb))
* Use `dct:creator` instead of `npx:signedBy` for the re-sign short-circuit check ([f96d793](https://github.com/Nanopublication/nanopub-js/commit/f96d793))
* Use the base URI as the trusty base ([1e75f66](https://github.com/Nanopublication/nanopub-js/commit/1e75f66))
* Properly use the `this` prefix in serialize ([e0963b3](https://github.com/Nanopublication/nanopub-js/commit/e0963b3))
* Handle trailing slash and `#` separators in URIs ([ea78c77](https://github.com/Nanopublication/nanopub-js/commit/ea78c77))
* Remove remaining references to nanopub-rs; update `Nanopub` naming ([3480f22](https://github.com/Nanopublication/nanopub-js/commit/3480f22))

## 0.1.0 (2026-01-15)


### Features

* Initial release of `@nanopub/nanopub-js`
* `Nanopub` class with creation from RDF strings and signing support ([a161ca2](https://github.com/Nanopublication/nanopub-js/commit/a161ca2))
* `fetchNanopub` and `querySparql` client functions ([e5a3238](https://github.com/Nanopublication/nanopub-js/commit/e5a3238))
* Search and convenience functions, plus `runTemplateQuery` ([dd96706](https://github.com/Nanopublication/nanopub-js/commit/dd96706))
* Serialization module with prefix handling ([393353b](https://github.com/Nanopublication/nanopub-js/commit/393353b))
* ESLint + Prettier configuration and test suite ([9e98f32](https://github.com/Nanopublication/nanopub-js/commit/9e98f32))
