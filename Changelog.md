## [1.22.2](https://github.com/AtomiCloud/nitrite.helium/compare/v1.22.1...v1.22.2) (2026-12-16)


### 🐛 Bug Fixes 🐛

* **ci:** pull base and buildkit images from mirror.gcr.io, not Docker Hub ([#19](https://github.com/AtomiCloud/nitrite.helium/issues/19)) ([5915a12](https://github.com/AtomiCloud/nitrite.helium/commit/5915a12b2534bff600cb042e77095699de6b8f46)), closes [nitrite.argon#35](https://github.com/AtomiCloud/nitrite.argon/issues/35)

## [1.22.1](https://github.com/AtomiCloud/nitrite.helium/compare/v1.22.0...v1.22.1) (2026-12-16)


### 🐛 Bug Fixes 🐛

* **auth:** skip cleanly (exit 0) when Logto client credentials are empty (G13) ([#18](https://github.com/AtomiCloud/nitrite.helium/issues/18)) ([20abde3](https://github.com/AtomiCloud/nitrite.helium/commit/20abde30f9e371a4d5696e4a151f56047f6d6bf4))

## [1.22.0](https://github.com/AtomiCloud/nitrite.helium/compare/v1.21.1...v1.22.0) (2026-12-16)


### 📜 Documentation 📜

* add contributor MDX tree and generated commit conventions ([2387490](https://github.com/AtomiCloud/nitrite.helium/commit/2387490933cf837ba29afd5aa350ad77aa973b91))
* prettier ([a5124e1](https://github.com/AtomiCloud/nitrite.helium/commit/a5124e156cb4a378fec99d4cecbcd6b43b44682d))


### ✨ Features ✨

* **auth:** default scope tin ([1ca6259](https://github.com/AtomiCloud/nitrite.helium/commit/1ca6259daab6b5dcb919e11d1917a7373d3e1a10))
* **auth:** replace Descope with Logto OAuth2 client_credentials ([18fbd44](https://github.com/AtomiCloud/nitrite.helium/commit/18fbd44df7969ed7f8af539e89a0178fc343c20b))
* **auth:** wire SNATCHERSEAL_AUTH__* via secret refs in cron chart + live check script ([4b29f0d](https://github.com/AtomiCloud/nitrite.helium/commit/4b29f0d2c10d6a9e5045b8173e3111a511c64c79))


### 🐛 Bug Fixes 🐛

* **deploy:** drop unpublished zinc chart dependency, align M2M env spelling with chart (G1, G10) ([d0e622c](https://github.com/AtomiCloud/nitrite.helium/commit/d0e622ce5a4173479103fdb5b724e39756310afe))
* **errors:** errorPortal.url config + TypeURI builder, Zinc adapter ports, typed vendor parsing, PlainDate UTC dates ([abcafec](https://github.com/AtomiCloud/nitrite.helium/commit/abcafecb0ac041b65f21af33b18f1634af283ecc))
* **round6:** KV recovery and transport-point admission, full cross-product proxy fence, boost-failure keeps dates eligible ([57117b1](https://github.com/AtomiCloud/nitrite.helium/commit/57117b1dde3d8ce59a99086983fe3442478ff744))
* **cli:** log only scalar app metadata ([4fb7dc4](https://github.com/AtomiCloud/nitrite.helium/commit/4fb7dc414bba714e74e88c5e3f3258f46553b047))
* **round5:** machine refund routes, boost-before-bulk ordering, publish/boost write admission, lazy KV, proxies in effect destinations ([f56a7f2](https://github.com/AtomiCloud/nitrite.helium/commit/f56a7f2908a5125ff148d67afd15d6a65eac89c9))
* **round7:** no auto-pipelining for effectful KV, driver-owned reconnect with bounded restart, web origin in fixture admission ([d3955da](https://github.com/AtomiCloud/nitrite.helium/commit/d3955da091396e4ca999932d812a24da126e2f4e))
* **shutdown:** own SIGTERM in entry point with bounded drain; split key-value client from cache; drop composite otel service name ([839af61](https://github.com/AtomiCloud/nitrite.helium/commit/839af6184e44f8237a2f4ddc5dbb67c42caa6d78))
* **round4:** per-effect stop gating, fallback boost, ready after init, effective destinations, strict auth optionals, PlainDate low-year arithmetic ([40c7b17](https://github.com/AtomiCloud/nitrite.helium/commit/40c7b17f3432ee91902d78127dc855a0b9ce1e21))
* **round3:** PlainDate, effect-boundary stop + single shutdown deadline + readiness marker, job outcomes, fixture-only effects, canonical portal origin, strict auth config/reply, tauros overlay ([776d18b](https://github.com/AtomiCloud/nitrite.helium/commit/776d18b50863f6d4a885de711d4b4821314704e7))
* **chart:** quote secret refs ([3781fa5](https://github.com/AtomiCloud/nitrite.helium/commit/3781fa5ac243065433d98fe011a1f6133ace775b))
* **auth:** redact config debug dump; allowlist OAuth error; sanitize body-read errors; expiry from request start ([30cbf4e](https://github.com/AtomiCloud/nitrite.helium/commit/30cbf4e6e73232b94d04a8eb51b2d68782c957a2))
* **auth:** require Zinc audience, extract token cache, AAA/should tests ([a4b1a82](https://github.com/AtomiCloud/nitrite.helium/commit/a4b1a823deb990d1d70581903da425a2215f7182))
* **zinc:** revert via the machine route (nitrite.zinc[#13](https://github.com/AtomiCloud/nitrite.helium/issues/13)) ([318faa5](https://github.com/AtomiCloud/nitrite.helium/commit/318faa594a25c64c267d4f3f10ac1550bf6ce700))
* **infra:** round-2 chart, release and auth docs findings ([606b6fc](https://github.com/AtomiCloud/nitrite.helium/commit/606b6fc9be63a2add86d3ac0f82a5a016356d2f7))
* **chart:** termination, folder-scoped secrets, origin labels, LPSM names ([34cdb73](https://github.com/AtomiCloud/nitrite.helium/commit/34cdb73c67a9c34cdd80c555686af375b7da1685))
* **round2:** typed search results, job outcomes + nonzero exits, fail-closed local effects, final binding/kv/portal validation ([03c8583](https://github.com/AtomiCloud/nitrite.helium/commit/03c8583dc85251dbfb1d9f55d54eb915b1d1e0b5))


### 🧪 Tests 🧪

* fix fetch input type ([4001d21](https://github.com/AtomiCloud/nitrite.helium/commit/4001d218eb8e8e7006cf5dc0f848714886036f9d))
* write per-tier coverage to reports/unit and add Garden verify task ([0d4a715](https://github.com/AtomiCloud/nitrite.helium/commit/0d4a71576eda631ee4a3bdad51e122b5324187e3))

## [1.21.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.21.0...v1.21.1) (2026-11-06)


### 🐛 Bug Fixes 🐛

* don't stop the schedule walk on its first date ([#36](https://github.com/AtomiCloud/nitroso.helium/issues/36)) ([0f287eb](https://github.com/AtomiCloud/nitroso.helium/commit/0f287ebbaa4a4b5adcad50ef5224d9a0b12e50f4))

## [1.21.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.20.1...v1.21.0) (2026-11-06)


### ✨ Features ✨

* release boost for newly opened KTMB dates ([#35](https://github.com/AtomiCloud/nitroso.helium/issues/35)) ([8c8a522](https://github.com/AtomiCloud/nitroso.helium/commit/8c8a522a0b41cb17aadaf364899a50429227ad35))

## [1.20.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.20.0...v1.20.1) (2026-11-06)


### 🐛 Bug Fixes 🐛

* KTMB token decoding + direct schedule updater ([#34](https://github.com/AtomiCloud/nitroso.helium/issues/34)) ([9eb8ace](https://github.com/AtomiCloud/nitroso.helium/commit/9eb8acec301f4c9fc244dda7bdec354e267ccda9)), closes [#x2](https://github.com/AtomiCloud/nitroso.helium/issues/x2)

## [1.20.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.19.1...v1.20.0) (2026-07-08)


### ✨ Features ✨

* **reverter:** revive reverter against zinc's guarded non-force revert ([c105e3e](https://github.com/AtomiCloud/nitroso.helium/commit/c105e3ec43d77f30326262154f3501bfe44f5881))


### 🐛 Bug Fixes 🐛

* **reverter:** tidy revert logging and error copy ([8754798](https://github.com/AtomiCloud/nitroso.helium/commit/87547983943b5fd34a6dcd47e2453206ebcd09f9))

## [1.19.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.19.0...v1.19.1) (2026-07-03)


### 🐛 Bug Fixes 🐛

* **reverter:** remove reverter cron that corrupts completed bookings ([a0b9992](https://github.com/AtomiCloud/nitroso.helium/commit/a0b99920abc4e51d704077ead39d3835d4d01b42))
* **helm:** sync Chart.lock after removing reverter dependency ([9c1dfc3](https://github.com/AtomiCloud/nitroso.helium/commit/9c1dfc3733c6dc31fc0a42f078f624f8139cece5))

## [1.19.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.18.1...v1.19.0) (2026-06-08)


### ✨ Features ✨

* print per-stream poll tally at end of multi-watch ([df51f5b](https://github.com/AtomiCloud/nitroso.helium/commit/df51f5b0ac0001079522c79498bb9ec238be3521))

## [1.18.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.18.0...v1.18.1) (2026-06-08)


### 🐛 Bug Fixes 🐛

* set ktmb requestSignature in config ([6a74f45](https://github.com/AtomiCloud/nitroso.helium/commit/6a74f45ad6ac11ddc53b9bcd93eb3da47c08422d))

## [1.18.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.17.0...v1.18.0) (2026-06-08)


### ✨ Features ✨

* mobile transport, x-real-ip spoof, settings-based multi-watch ([fa9cc03](https://github.com/AtomiCloud/nitroso.helium/commit/fa9cc03bb8e340cb28ac161d2b886d73d5187f93))


### 🚀 Performance Improvement 🚀

* extract tokens via regex, drop per-poll logging ([7bf3779](https://github.com/AtomiCloud/nitroso.helium/commit/7bf377951fb3b655c053e0ad65aaa17f595bf658))

## [1.17.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.16.0...v1.17.0) (2025-08-03)


### ✨ Features ✨

* **eso:** use v1 instead of v1beta ([bd919df](https://github.com/AtomiCloud/nitroso.helium/commit/bd919df1d72d51e0ce83221ff8c9340aef44f8f5))
* **eso:** use v1 instead of v1beta ([8cdeff5](https://github.com/AtomiCloud/nitroso.helium/commit/8cdeff58d5f31aa1c113d8c8c0429254cad69563))

## [1.16.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.15.0...v1.16.0) (2025-07-26)


### ✨ Features ✨

* upgrade to latest infra ([8ae496a](https://github.com/AtomiCloud/nitroso.helium/commit/8ae496abfe2d686e59ea915245dedc85d2f5ce03))


### 🐛 Bug Fixes 🐛

* incorrect releaser config ([5ff85d9](https://github.com/AtomiCloud/nitroso.helium/commit/5ff85d98732b05db4eab27be31803ce656a5ba4f))
* missing prettierrc ([655090d](https://github.com/AtomiCloud/nitroso.helium/commit/655090d9615399defb648b2fc83e24c1242b6f77))
* revert to older ci scripts ([61c8886](https://github.com/AtomiCloud/nitroso.helium/commit/61c888641160fddaaaff213406057b4ddf41adcb))
* use stateless search for better polling performance ([584aeb7](https://github.com/AtomiCloud/nitroso.helium/commit/584aeb748964c9c6ad92cd7ab6b6ab3fee1bbf09))

## [1.15.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.14.2...v1.15.0) (2024-08-11)


### ✨ Features ✨

* upgrade to use infisical ([ac0f3b9](https://github.com/AtomiCloud/nitroso.helium/commit/ac0f3b9816fb34cdbe2eb65da2375573942067fc))

## [1.14.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.14.1...v1.14.2) (2024-08-08)


### 🐛 Bug Fixes 🐛

* not converting cli input to JS objects ([8e7c646](https://github.com/AtomiCloud/nitroso.helium/commit/8e7c6469d9eb23a9180a87b84d093aab4665eb98))

## [1.14.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.14.0...v1.14.1) (2024-08-08)


### 🐛 Bug Fixes 🐛

* incorrect nan check ([7827468](https://github.com/AtomiCloud/nitroso.helium/commit/782746884acc6e679b0b5169a954b1db68b95d18))

## [1.14.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.13.0...v1.14.0) (2024-08-08)


### ✨ Features ✨

* allow for multi-watch ([13d0348](https://github.com/AtomiCloud/nitroso.helium/commit/13d03482b26f214c0e1b622f39058c51ad940feb))

## [1.13.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.12.2...v1.13.0) (2024-07-13)


### ✨ Features ✨

* allow buying reversion every 5 minutes ([419de5f](https://github.com/AtomiCloud/nitroso.helium/commit/419de5f7382dbfa91d4da090caefa624c75e5f4f))

## [1.12.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.12.1...v1.12.2) (2024-07-11)


### 🐛 Bug Fixes 🐛

* decrease to 5 month for accuracy ([c2306c1](https://github.com/AtomiCloud/nitroso.helium/commit/c2306c1c2146627c335ead7e95cc0023806e16a8))
* release script ([8d3dde5](https://github.com/AtomiCloud/nitroso.helium/commit/8d3dde5a512331adcc3cba6994e8c039c22f7d76))

## [1.12.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.12.0...v1.12.1) (2024-03-09)


### 🐛 Bug Fixes 🐛

* useless logs costing grafana cost ([966c724](https://github.com/AtomiCloud/nitroso.helium/commit/966c7248720637ac50105953d05652724b1bc3c6))

## [1.12.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.11.2...v1.12.0) (2024-02-29)


### ✨ Features ✨

* refunder ([c434fdc](https://github.com/AtomiCloud/nitroso.helium/commit/c434fdc57b8c185bc7b771ed5998b30fd1cfea15))

## [1.11.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.11.1...v1.11.2) (2024-02-29)


### 🐛 Bug Fixes 🐛

* incorrect transformer annotations ([5114baf](https://github.com/AtomiCloud/nitroso.helium/commit/5114baf6842d23f112f5d91d2be0b6734bbd82cb))

## [1.11.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.11.0...v1.11.1) (2024-02-28)


### 🐛 Bug Fixes 🐛

* missing config keys ([2facf38](https://github.com/AtomiCloud/nitroso.helium/commit/2facf38462ec538104ed75fc7433c2564b1eb632))

## [1.11.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.10.0...v1.11.0) (2024-02-28)


### ✨ Features ✨

* delay configurations ([a3e8a90](https://github.com/AtomiCloud/nitroso.helium/commit/a3e8a9041af655524b487a8d0ba0ced0ce911fda))

## [1.10.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.9.3...v1.10.0) (2024-02-28)


### ✨ Features ✨

* emulate rotating proxy ([b3404d1](https://github.com/AtomiCloud/nitroso.helium/commit/b3404d18a1a46c3384ca53ec9332a5db0fa65639))

## [1.9.3](https://github.com/AtomiCloud/nitroso.helium/compare/v1.9.2...v1.9.3) (2024-02-26)


### 🐛 Bug Fixes 🐛

* allow failure in polling due to proxy ([509a6af](https://github.com/AtomiCloud/nitroso.helium/commit/509a6af178cebd5eb82bd8fbcf9d27eea804fc51))

## [1.9.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.9.1...v1.9.2) (2024-02-26)


### 🐛 Bug Fixes 🐛

* allow buffer to prevent rate limit ([bafa1ee](https://github.com/AtomiCloud/nitroso.helium/commit/bafa1ee16465a049f36b6be0169091efa2ea0fc5))

## [1.9.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.9.0...v1.9.1) (2024-02-26)


### 🐛 Bug Fixes 🐛

* buffer scheduler with 1s delays ([6140d95](https://github.com/AtomiCloud/nitroso.helium/commit/6140d954edff970a6786baf7e462501379500d61))

## [1.9.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.8.0...v1.9.0) (2024-02-26)

## [1.8.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.7.1...v1.8.0) (2024-02-26)


### ✨ Features ✨

* include caller logs ([a1535cc](https://github.com/AtomiCloud/nitroso.helium/commit/a1535cc738a96c39061335efbdc84aa8b9fdff93))

## [1.7.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.7.0...v1.7.1) (2024-02-26)


### 🚀 Performance Improvement 🚀

* additional logs to check wrong ([eed24c0](https://github.com/AtomiCloud/nitroso.helium/commit/eed24c00b8d7917ea0d9584bc3e3ffcaef3cd272))

## [1.7.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.6.0...v1.7.0) (2024-02-26)


### ✨ Features ✨

* allow for proxy ([48a8fa2](https://github.com/AtomiCloud/nitroso.helium/commit/48a8fa25f64635838f359c295cf01326db7fd65d))


### 🐛 Bug Fixes 🐛

* missing config sync ([f2ab9ab](https://github.com/AtomiCloud/nitroso.helium/commit/f2ab9abd92cc90a258a9b684b94734d489468155))

## [1.6.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.5.4...v1.6.0) (2024-02-24)


### ✨ Features ✨

* incorrect flake versions ([a68dc90](https://github.com/AtomiCloud/nitroso.helium/commit/a68dc901de433e6ad0d737f802cbf4399ef57216))
* migrate to new CI ([7704fcd](https://github.com/AtomiCloud/nitroso.helium/commit/7704fcd505c2c1af6ab7f6963087183b377966cd))


### 🐛 Bug Fixes 🐛

* incorrect release ([4f841d2](https://github.com/AtomiCloud/nitroso.helium/commit/4f841d2b4a623bd0bfe9bceb6e5c26056f97f821))
* incorrect setup docker action ([9c5526c](https://github.com/AtomiCloud/nitroso.helium/commit/9c5526c068b49d7f3e7f895958e5208ee6260150))

## [1.5.4](https://github.com/AtomiCloud/nitroso.helium/compare/v1.5.3...v1.5.4) (2023-12-31)


### 🐛 Bug Fixes 🐛

* correct schedeule and command ([f67655c](https://github.com/AtomiCloud/nitroso.helium/commit/f67655c622a6fd7baef215a9108d18a5d60e2e18))

## [1.5.3](https://github.com/AtomiCloud/nitroso.helium/compare/v1.5.2...v1.5.3) (2023-12-31)


### 🐛 Bug Fixes 🐛

* incorrect image ([22b6d8a](https://github.com/AtomiCloud/nitroso.helium/commit/22b6d8a2c791a8ac0fe88e884613c784009c7d90))
* increase schedule timing ([07a039e](https://github.com/AtomiCloud/nitroso.helium/commit/07a039ee9e3cbb02cdeec66e7484e531f13bb21c))

## [1.5.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.5.1...v1.5.2) (2023-12-31)


### 🐛 Bug Fixes 🐛

* attempt to use UTC timing ([0052a08](https://github.com/AtomiCloud/nitroso.helium/commit/0052a0890373efde4d2939f9697b6d5d9476b6da))

## [1.5.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.5.0...v1.5.1) (2023-12-31)


### 🐛 Bug Fixes 🐛

* attempt to change timezone ([1784402](https://github.com/AtomiCloud/nitroso.helium/commit/17844020552005a6a4d52492dac86ba9752b4b44))

## [1.5.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.6...v1.5.0) (2023-12-31)


### ✨ Features ✨

* utility command to see tickets on CLI ([f50e2f3](https://github.com/AtomiCloud/nitroso.helium/commit/f50e2f3f2555da5277bd8e5527429cddcda90e30))


### 🐛 Bug Fixes 🐛

* schedule updater ([52aa82a](https://github.com/AtomiCloud/nitroso.helium/commit/52aa82ae52a24d9247f99446958d7ae4e568259d))

## [1.4.6](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.5...v1.4.6) (2023-12-27)


### 🐛 Bug Fixes 🐛

* conflicting root secret name ([e51f318](https://github.com/AtomiCloud/nitroso.helium/commit/e51f318fa25be58a1a819b51afd9b27d8c2cec8e))

## [1.4.5](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.4...v1.4.5) (2023-12-21)


### 🐛 Bug Fixes 🐛

* incorrect OTEL configuration ([9b881c8](https://github.com/AtomiCloud/nitroso.helium/commit/9b881c8e55875454637330bed6a0c1aa9fac0b69))

## [1.4.4](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.3...v1.4.4) (2023-12-20)


### 🐛 Bug Fixes 🐛

* fullname override for pichu, pikachu and raichu landscapes ([a1adc37](https://github.com/AtomiCloud/nitroso.helium/commit/a1adc3777bb0bd971b4f6a55874db32fb4ed2a71))

## [1.4.3](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.2...v1.4.3) (2023-12-20)


### 🐛 Bug Fixes 🐛

* use different cache to point to redis ([3acf96a](https://github.com/AtomiCloud/nitroso.helium/commit/3acf96a28fd0d7016f4992a7ecbe20f009d4565d))

## [1.4.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.1...v1.4.2) (2023-12-17)


### 🐛 Bug Fixes 🐛

* incorrect configuration for lapras ([093d0dc](https://github.com/AtomiCloud/nitroso.helium/commit/093d0dccc121896d6e47405e15a9344b6246cc0b))

## [1.4.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.4.0...v1.4.1) (2023-12-17)


### 🐛 Bug Fixes 🐛

* missing modules for production ([e0a5137](https://github.com/AtomiCloud/nitroso.helium/commit/e0a5137a3c862fedd5e943396e41d6d140239ea4))

## [1.4.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.3.3...v1.4.0) (2023-12-17)


### ✨ Features ✨

* remove tsyringe and use JS for production ([5e50383](https://github.com/AtomiCloud/nitroso.helium/commit/5e5038320e0cd00a0ed25f6696f78cf7be6c0b63))

## [1.3.3](https://github.com/AtomiCloud/nitroso.helium/compare/v1.3.2...v1.3.3) (2023-12-16)


### 🐛 Bug Fixes 🐛

* publishing direction and date ([c0e5b0a](https://github.com/AtomiCloud/nitroso.helium/commit/c0e5b0a29d3e53442b082a66777fc55ac3906fff))

## [1.3.2](https://github.com/AtomiCloud/nitroso.helium/compare/v1.3.1...v1.3.2) (2023-12-16)


### 🐛 Bug Fixes 🐛

* syntax error and logging sensitive info ([b2552b2](https://github.com/AtomiCloud/nitroso.helium/commit/b2552b240b9cf8d135e7534bf56831214fdddc46))

## [1.3.1](https://github.com/AtomiCloud/nitroso.helium/compare/v1.3.0...v1.3.1) (2023-12-16)


### 🐛 Bug Fixes 🐛

* make it compatible with atomi systems using cache instead of caches ([9bce575](https://github.com/AtomiCloud/nitroso.helium/commit/9bce57596486378d4bfa85724c71eccd1bd372b5))

## [1.3.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.2.0...v1.3.0) (2023-12-13)


### ✨ Features ✨

* release helm ([2b5d4bf](https://github.com/AtomiCloud/nitroso.helium/commit/2b5d4bf8d8d8412bb60bd8f37f518304d0495b10))

## [1.2.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.1.0...v1.2.0) (2023-12-13)


### ✨ Features ✨

* migrate direction enum to JToW and WToJ confirming to server ([513fa1b](https://github.com/AtomiCloud/nitroso.helium/commit/513fa1be7db94efd3a6d637e678809c108f931eb))

## [1.1.0](https://github.com/AtomiCloud/nitroso.helium/compare/v1.0.0...v1.1.0) (2023-12-13)


### ✨ Features ✨

* publish tagging ([6f8c7c0](https://github.com/AtomiCloud/nitroso.helium/commit/6f8c7c04c699968774995fa91c84c6468b88b60f))


### 🐛 Bug Fixes 🐛

* better changelog ([8080c98](https://github.com/AtomiCloud/nitroso.helium/commit/8080c9827724e8d9c62973e091c782bc6048ff9b))

## 1.0.0 (2023-12-13)


### New Features

* initial commit ([2d50c39](https://github.com/AtomiCloud/nitroso.helium/commit/2d50c39c382e51153efd0ef8367a7eb169c110c1))
