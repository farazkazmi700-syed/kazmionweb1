# Third-party dependencies

The table inventories the packages installed by the Phase 4 lockfile on Linux x64. The lockfile records platform-specific optional packages for other environments. Regenerate the inventory after dependency updates with `pnpm licenses list --json --recursive`.

The accessibility requirement uses axe and its Playwright adapter under MPL-2.0. Lightning CSS is an optional dependency of the Vite toolchain under MPL-2.0. Browserslist data in caniuse-lite is CC-BY-4.0. These licenses apply to development tooling and its data.

Container services are PostgreSQL (PostgreSQL License), Redis 7.2 (BSD-3-Clause), and Mailpit (MIT). The Compose image tags control the exact service versions.

Phase 7 adds the official `@modelcontextprotocol/sdk` TypeScript SDK (1.32.2, MIT) for Streamable HTTP and protocol integration testing.

Phase 8 adds `stripe` (23.2.0, MIT) for billing and `@mdx-js/mdx` (3.1.1, MIT) for prerendering the repository-owned guide.

The high-severity dependency audit passed. The registry reports the following moderate advisory for the specified NestJS 10 major version.

- @nestjs/core Improperly Neutralizes Special Elements in Output Used by a Downstream Component ('Injection'). The advisory lists >=11.1.18 as patched. [GHSA-36xv-jgw5-4q75](https://github.com/advisories/GHSA-36xv-jgw5-4q75)

| Package | Installed version | License |
|---|---|---|
| `@alloc/quick-lru` | 5.3.0 | MIT |
| `@axe-core/playwright` | 4.14.1 | MPL-2.0 |
| `@babel/code-frame` | 7.29.7 | MIT |
| `@babel/compat-data` | 7.29.7 | MIT |
| `@babel/core` | 7.29.16 | MIT |
| `@babel/generator` | 7.29.16 | MIT |
| `@babel/helper-compilation-targets` | 7.29.13 | MIT |
| `@babel/helper-globals` | 7.29.7 | MIT |
| `@babel/helper-module-imports` | 7.29.7 | MIT |
| `@babel/helper-module-transforms` | 7.29.16 | MIT |
| `@babel/helper-plugin-utils` | 7.29.7 | MIT |
| `@babel/helper-string-parser` | 7.29.15 | MIT |
| `@babel/helper-validator-identifier` | 7.29.7 | MIT |
| `@babel/helper-validator-option` | 7.29.7 | MIT |
| `@babel/helpers` | 7.29.16 | MIT |
| `@babel/parser` | 7.29.15 | MIT |
| `@babel/plugin-transform-react-jsx-self` | 7.29.7 | MIT |
| `@babel/plugin-transform-react-jsx-source` | 7.29.7 | MIT |
| `@babel/runtime` | 7.29.16 | MIT |
| `@babel/template` | 7.29.7 | MIT |
| `@babel/traverse` | 7.29.16 | MIT |
| `@babel/types` | 7.29.15 | MIT |
| `@borewit/text-codec` | 0.2.3 | MIT |
| `@commitlint/cli` | 20.5.3 | MIT |
| `@commitlint/config-conventional` | 20.5.3 | MIT |
| `@commitlint/config-validator` | 20.5.0 | MIT |
| `@commitlint/ensure` | 20.5.3 | MIT |
| `@commitlint/execute-rule` | 20.0.0 | MIT |
| `@commitlint/format` | 20.5.0 | MIT |
| `@commitlint/is-ignored` | 20.5.0 | MIT |
| `@commitlint/lint` | 20.5.3 | MIT |
| `@commitlint/load` | 20.5.3 | MIT |
| `@commitlint/message` | 20.4.3 | MIT |
| `@commitlint/parse` | 20.5.0 | MIT |
| `@commitlint/read` | 20.5.0 | MIT |
| `@commitlint/resolve-extends` | 20.5.3 | MIT |
| `@commitlint/rules` | 20.5.3 | MIT |
| `@commitlint/to-lines` | 20.0.0 | MIT |
| `@commitlint/top-level` | 20.4.3 | MIT |
| `@commitlint/types` | 20.5.0 | MIT |
| `@conventional-changelog/git-client` | 2.7.0 | MIT |
| `@epic-web/invariant` | 1.0.0 | MIT |
| `@esbuild/linux-x64` | 0.25.12 | MIT |
| `@eslint-community/eslint-utils` | 4.10.1 | MIT |
| `@eslint-community/regexpp` | 4.12.4 | MIT |
| `@eslint/config-array` | 0.21.2 | Apache-2.0 |
| `@eslint/config-helpers` | 0.4.2 | Apache-2.0 |
| `@eslint/core` | 0.17.0 | Apache-2.0 |
| `@eslint/eslintrc` | 3.3.7 | MIT |
| `@eslint/js` | 9.39.5 | MIT |
| `@eslint/object-schema` | 2.1.7 | Apache-2.0 |
| `@eslint/plugin-kit` | 0.4.1 | Apache-2.0 |
| `@humanfs/core` | 0.19.2 | Apache-2.0 |
| `@humanfs/node` | 0.16.8 | Apache-2.0 |
| `@humanfs/types` | 0.15.0 | Apache-2.0 |
| `@humanwhocodes/module-importer` | 1.0.1 | Apache-2.0 |
| `@humanwhocodes/retry` | 0.4.3 | Apache-2.0 |
| `@ioredis/commands` | 1.10.0 | MIT |
| `@isaacs/nonrecursive-glob-match` | 1.1.0 | BlueOak-1.0.0 |
| `@jridgewell/gen-mapping` | 0.3.13 | MIT |
| `@jridgewell/remapping` | 2.3.5 | MIT |
| `@jridgewell/resolve-uri` | 3.1.3 | MIT |
| `@jridgewell/sourcemap-codec` | 1.6.0 | MIT |
| `@jridgewell/trace-mapping` | 0.3.31 | MIT |
| `@lukeed/csprng` | 1.1.0 | MIT |
| `@microsoft/tsdoc` | 0.15.1 | MIT |
| `@msgpackr-extract/msgpackr-extract-linux-x64` | 3.0.7 | MIT |
| `@nestjs/common` | 10.4.22 | MIT |
| `@nestjs/core` | 10.4.22 | MIT |
| `@nestjs/mapped-types` | 2.0.5 | MIT |
| `@nestjs/platform-express` | 10.4.22 | MIT |
| `@nestjs/swagger` | 7.4.2 | MIT |
| `@noble/hashes` | 1.8.0 | MIT |
| `@nodelib/fs.scandir` | 2.1.5 | MIT |
| `@nodelib/fs.stat` | 2.0.5 | MIT |
| `@nodelib/fs.walk` | 1.2.8 | MIT |
| `@nuxtjs/opencollective` | 0.3.2 | MIT |
| `@paralleldrive/cuid2` | 2.3.1 | MIT |
| `@phc/format` | 1.0.0 | MIT |
| `@pinojs/redact` | 0.4.0 | MIT |
| `@playwright/test` | 1.65.1 | Apache-2.0 |
| `@prisma/client` | 6.19.0 | Apache-2.0 |
| `@prisma/config` | 6.19.0 | Apache-2.0 |
| `@prisma/debug` | 6.19.0 | Apache-2.0 |
| `@prisma/engines` | 6.19.0 | Apache-2.0 |
| `@prisma/engines-version` | 6.19.0-26.2ba551f319ab1df4bc874a89965d8b3641056773 | Apache-2.0 |
| `@prisma/fetch-engine` | 6.19.0 | Apache-2.0 |
| `@prisma/get-platform` | 6.19.0 | Apache-2.0 |
| `@radix-ui/primitive` | 1.2.0 | MIT |
| `@radix-ui/react-collection` | 1.2.0 | MIT |
| `@radix-ui/react-compose-refs` | 1.1.5 | MIT |
| `@radix-ui/react-context` | 1.3.0 | MIT |
| `@radix-ui/react-dialog` | 1.3.1 | MIT |
| `@radix-ui/react-direction` | 1.2.0 | MIT |
| `@radix-ui/react-dismissable-layer` | 1.2.1 | MIT |
| `@radix-ui/react-focus-guards` | 1.2.0 | MIT |
| `@radix-ui/react-focus-scope` | 1.3.1 | MIT |
| `@radix-ui/react-id` | 1.1.4 | MIT |
| `@radix-ui/react-portal` | 1.2.0 | MIT |
| `@radix-ui/react-presence` | 1.1.11 | MIT |
| `@radix-ui/react-primitive` | 2.2.0 | MIT |
| `@radix-ui/react-roving-focus` | 1.2.1 | MIT |
| `@radix-ui/react-slot` | 1.5.0 | MIT |
| `@radix-ui/react-tabs` | 1.2.1 | MIT |
| `@radix-ui/react-use-callback-ref` | 1.1.5 | MIT |
| `@radix-ui/react-use-controllable-state` | 1.3.0 | MIT |
| `@radix-ui/react-use-effect-event` | 0.0.5 | MIT |
| `@radix-ui/react-use-is-hydrated` | 0.1.3 | MIT |
| `@radix-ui/react-use-layout-effect` | 1.1.4 | MIT |
| `@rolldown/pluginutils` | 1.0.0-beta.27 | MIT |
| `@rollup/rollup-linux-x64-gnu` | 4.69.0 | MIT |
| `@simple-libs/child-process-utils` | 1.0.2 | MIT |
| `@simple-libs/stream-utils` | 1.2.0 | MIT |
| `@standard-schema/spec` | 1.1.0 | MIT |
| `@tanstack/query-core` | 5.108.4 | MIT |
| `@tanstack/react-query` | 5.108.4 | MIT |
| `@tanstack/react-table` | 8.21.3 | MIT |
| `@tanstack/react-virtual` | 3.14.29 | MIT |
| `@tanstack/table-core` | 8.21.3 | MIT |
| `@tanstack/virtual-core` | 3.19.14 | MIT |
| `@tokenizer/inflate` | 0.4.1 | MIT |
| `@tokenizer/token` | 0.3.0 | MIT |
| `@turbo/linux-64` | 2.11.13 | MIT |
| `@types/babel__core` | 7.20.5 | MIT |
| `@types/babel__generator` | 7.27.0 | MIT |
| `@types/babel__template` | 7.4.4 | MIT |
| `@types/babel__traverse` | 7.28.0 | MIT |
| `@types/body-parser` | 2.2.0 | MIT |
| `@types/chai` | 5.2.3 | MIT |
| `@types/connect` | 3.4.38 | MIT |
| `@types/cookiejar` | 2.1.5 | MIT |
| `@types/d3-array` | 3.2.2 | MIT |
| `@types/d3-color` | 3.1.3 | MIT |
| `@types/d3-ease` | 3.0.2 | MIT |
| `@types/d3-interpolate` | 3.0.4 | MIT |
| `@types/d3-path` | 3.1.1 | MIT |
| `@types/d3-scale` | 4.0.9 | MIT |
| `@types/d3-shape` | 3.2.0 | MIT |
| `@types/d3-time` | 3.0.4 | MIT |
| `@types/d3-timer` | 3.0.2 | MIT |
| `@types/deep-eql` | 4.0.2 | MIT |
| `@types/estree` | 1.0.11 | MIT |
| `@types/express` | 4.17.25 | MIT |
| `@types/express-serve-static-core` | 4.19.9 | MIT |
| `@types/http-errors` | 2.0.5 | MIT |
| `@types/json-schema` | 7.0.15 | MIT |
| `@types/methods` | 1.1.4 | MIT |
| `@types/mime` | 1.3.5 | MIT |
| `@types/node` | 22.20.7 | MIT |
| `@types/nodemailer` | 8.0.2 | MIT |
| `@types/prop-types` | 15.7.15 | MIT |
| `@types/qs` | 6.15.1 | MIT |
| `@types/range-parser` | 1.2.7 | MIT |
| `@types/react` | 18.3.32 | MIT |
| `@types/react-dom` | 18.3.7 | MIT |
| `@types/send` | 0.17.6, 1.2.1 | MIT |
| `@types/serve-static` | 1.15.10 | MIT |
| `@types/superagent` | 8.1.11 | MIT |
| `@types/supertest` | 6.0.3 | MIT |
| `@typescript-eslint/eslint-plugin` | 8.74.0 | MIT |
| `@typescript-eslint/parser` | 8.74.0 | MIT |
| `@typescript-eslint/project-service` | 8.74.0 | MIT |
| `@typescript-eslint/scope-manager` | 8.74.0 | MIT |
| `@typescript-eslint/tsconfig-utils` | 8.74.0 | MIT |
| `@typescript-eslint/type-utils` | 8.74.0 | MIT |
| `@typescript-eslint/types` | 8.74.0 | MIT |
| `@typescript-eslint/typescript-estree` | 8.74.0 | MIT |
| `@typescript-eslint/utils` | 8.74.0 | MIT |
| `@typescript-eslint/visitor-keys` | 8.74.0 | MIT |
| `@vitejs/plugin-react` | 4.7.0 | MIT |
| `@vitest/expect` | 4.1.12 | MIT |
| `@vitest/mocker` | 4.1.12 | MIT |
| `@vitest/pretty-format` | 4.1.12 | MIT |
| `@vitest/runner` | 4.1.12 | MIT |
| `@vitest/snapshot` | 4.1.12 | MIT |
| `@vitest/spy` | 4.1.12 | MIT |
| `@vitest/utils` | 4.1.12 | MIT |
| `accepts` | 1.3.8 | MIT |
| `acorn` | 8.19.0 | MIT |
| `acorn-jsx` | 5.3.2 | MIT |
| `ajv` | 6.15.0, 8.20.0 | MIT |
| `ansi-regex` | 5.0.1 | MIT |
| `ansi-styles` | 4.3.0 | MIT |
| `any-promise` | 1.3.0 | MIT |
| `anymatch` | 3.1.3 | ISC |
| `append-field` | 1.0.0 | MIT |
| `arg` | 5.0.2 | MIT |
| `argon2` | 0.44.0 | MIT |
| `argparse` | 2.0.1 | Python-2.0 |
| `aria-hidden` | 1.2.6 | MIT |
| `array-flatten` | 1.1.1 | MIT |
| `array-ify` | 1.0.0 | MIT |
| `asap` | 2.0.6 | MIT |
| `assertion-error` | 2.0.1 | MIT |
| `asynckit` | 0.4.0 | MIT |
| `atomic-sleep` | 1.0.0 | MIT |
| `axe-core` | 4.14.1 | MPL-2.0 |
| `balanced-match` | 1.0.2, 4.0.4 | MIT |
| `baseline-browser-mapping` | 2.11.40 | Apache-2.0 |
| `binary-extensions` | 2.3.0 | MIT |
| `body-parser` | 1.20.9 | MIT |
| `brace-expansion` | 1.1.22, 5.1.0 | MIT |
| `braces` | 3.0.3 | MIT |
| `browserslist` | 4.29.6 | MIT |
| `bullmq` | 5.81.6 | MIT |
| `busboy` | 1.6.0 | MIT |
| `bytes` | 3.1.2 | MIT |
| `c12` | 3.1.0 | MIT |
| `call-bind-apply-helpers` | 1.0.2 | MIT |
| `call-bound` | 1.0.4 | MIT |
| `callsites` | 3.1.0 | MIT |
| `camelcase-css` | 2.0.1 | MIT |
| `caniuse-lite` | 1.0.30001829 | CC-BY-4.0 |
| `chai` | 6.3.0 | MIT |
| `chalk` | 4.1.2 | MIT |
| `chokidar` | 3.6.0, 4.0.3 | MIT |
| `citty` | 0.1.6, 0.2.2 | MIT |
| `cliui` | 8.0.1 | ISC |
| `clsx` | 2.1.1 | MIT |
| `cluster-key-slot` | 1.1.1 | Apache-2.0 |
| `color-convert` | 2.0.1 | MIT |
| `color-name` | 1.1.4 | MIT |
| `combined-stream` | 1.0.8 | MIT |
| `commander` | 4.1.1 | MIT |
| `compare-func` | 2.0.0 | MIT |
| `component-emitter` | 1.3.1 | MIT |
| `concat-map` | 0.0.1 | MIT |
| `confbox` | 0.2.4, 0.3.2 | MIT |
| `consola` | 2.15.3, 3.4.2 | MIT |
| `content-disposition` | 0.5.4 | MIT |
| `content-type` | 1.0.5 | MIT |
| `conventional-changelog-angular` | 8.3.1 | ISC |
| `conventional-changelog-conventionalcommits` | 9.3.1 | ISC |
| `conventional-commits-parser` | 6.4.0 | MIT |
| `convert-source-map` | 2.0.0 | MIT |
| `cookie` | 0.7.2, 1.1.1 | MIT |
| `cookie-signature` | 1.0.7, 1.2.2 | MIT |
| `cookiejar` | 2.1.4 | MIT |
| `cors` | 2.8.5 | MIT |
| `cosmiconfig` | 9.0.2 | MIT |
| `cosmiconfig-typescript-loader` | 6.3.0 | MIT |
| `cron-parser` | 4.9.0 | MIT |
| `cross-env` | 10.1.0 | MIT |
| `cross-spawn` | 7.1.2 | MIT |
| `csstype` | 3.2.4 | MIT |
| `d3-array` | 3.2.5 | ISC |
| `d3-color` | 3.1.1 | ISC |
| `d3-ease` | 3.0.2 | BSD-3-Clause |
| `d3-format` | 3.1.3 | ISC |
| `d3-interpolate` | 3.0.2 | ISC |
| `d3-path` | 3.1.1 | ISC |
| `d3-scale` | 4.0.3 | ISC |
| `d3-shape` | 3.2.1 | ISC |
| `d3-time` | 3.1.1 | ISC |
| `d3-time-format` | 4.1.1 | ISC |
| `d3-timer` | 3.0.2 | ISC |
| `debug` | 2.6.9, 4.4.3 | MIT |
| `decimal.js-light` | 2.5.1 | MIT |
| `deep-is` | 0.1.4 | MIT |
| `deepmerge-ts` | 8.0.0 | BSD-3-Clause |
| `defu` | 6.1.7 | MIT |
| `delayed-stream` | 1.0.0 | MIT |
| `denque` | 2.1.0 | Apache-2.0 |
| `depd` | 2.0.0 | MIT |
| `destr` | 2.0.5 | MIT |
| `destroy` | 1.2.0 | MIT |
| `detect-libc` | 2.1.2 | Apache-2.0 |
| `detect-node-es` | 1.1.0 | MIT |
| `dezalgo` | 1.0.4 | ISC |
| `didyoumean` | 1.2.2 | Apache-2.0 |
| `dlv` | 1.1.3 | MIT |
| `dom-helpers` | 5.2.1 | MIT |
| `dot-prop` | 5.3.0 | MIT |
| `dotenv` | 16.6.1 | BSD-2-Clause |
| `dunder-proto` | 1.0.1 | MIT |
| `ee-first` | 1.1.1 | MIT |
| `effect` | 3.22.1 | MIT |
| `electron-to-chromium` | 1.5.495 | ISC |
| `emoji-regex` | 8.0.0 | MIT |
| `empathic` | 2.0.0 | MIT |
| `encodeurl` | 2.0.3 | MIT |
| `env-paths` | 2.2.1 | MIT |
| `error-ex` | 1.3.4 | MIT |
| `es-define-property` | 1.0.1 | MIT |
| `es-errors` | 1.3.0 | MIT |
| `es-module-lexer` | 2.3.2 | MIT |
| `es-object-atoms` | 1.1.2 | MIT |
| `es-set-tostringtag` | 2.1.0 | MIT |
| `es-toolkit` | 1.53.2 | MIT |
| `esbuild` | 0.25.12 | MIT |
| `escalade` | 3.2.0 | MIT |
| `escape-html` | 1.0.3 | MIT |
| `escape-string-regexp` | 4.0.0 | MIT |
| `eslint` | 9.39.5 | MIT |
| `eslint-scope` | 8.4.0 | BSD-2-Clause |
| `eslint-visitor-keys` | 3.4.3, 4.2.1, 5.0.1 | Apache-2.0 |
| `espree` | 10.4.0 | BSD-2-Clause |
| `esquery` | 1.7.0 | BSD-3-Clause |
| `esrecurse` | 4.3.0 | BSD-2-Clause |
| `estraverse` | 5.3.0 | BSD-2-Clause |
| `estree-walker` | 3.0.3 | MIT |
| `esutils` | 2.0.3 | BSD-2-Clause |
| `etag` | 1.8.1 | MIT |
| `eventemitter3` | 4.0.7 | MIT |
| `expect-type` | 1.4.0 | Apache-2.0 |
| `express` | 4.22.3 | MIT |
| `exsolve` | 1.2.0 | MIT |
| `fast-check` | 3.23.2, 4.11.0 | MIT |
| `fast-deep-equal` | 3.1.3 | MIT |
| `fast-equals` | 5.4.6 | MIT |
| `fast-glob` | 3.3.3 | MIT |
| `fast-json-stable-stringify` | 2.1.0 | MIT |
| `fast-levenshtein` | 2.0.6 | MIT |
| `fast-safe-stringify` | 2.1.1 | MIT |
| `fast-uri` | 3.1.9 | BSD-3-Clause |
| `fastq` | 1.20.3 | ISC |
| `fdir` | 6.5.0 | MIT |
| `file-entry-cache` | 8.0.0 | MIT |
| `file-type` | 21.3.2 | MIT |
| `fill-range` | 7.1.1 | MIT |
| `finalhandler` | 1.3.2 | MIT |
| `find-up` | 5.0.0 | MIT |
| `flat-cache` | 4.0.1 | MIT |
| `flatted` | 3.4.4 | ISC |
| `form-data` | 4.0.6 | MIT |
| `formidable` | 3.5.4 | MIT |
| `forwarded` | 0.2.0 | MIT |
| `fresh` | 0.5.2 | MIT |
| `function-bind` | 1.1.2 | MIT |
| `gensync` | 1.0.0-beta.2 | MIT |
| `get-caller-file` | 2.0.5 | ISC |
| `get-intrinsic` | 1.3.0 | MIT |
| `get-nonce` | 1.0.1 | MIT |
| `get-proto` | 1.0.1 | MIT |
| `giget` | 2.0.0 | MIT |
| `git-raw-commits` | 5.0.1 | MIT |
| `glob-parent` | 5.1.2, 6.0.2 | ISC |
| `global-directory` | 5.0.0 | MIT |
| `globals` | 14.0.0 | MIT |
| `gopd` | 1.2.0 | MIT |
| `has-flag` | 4.0.0 | MIT |
| `has-symbols` | 1.1.0 | MIT |
| `has-tostringtag` | 1.0.2 | MIT |
| `hasown` | 2.0.4 | MIT |
| `http-errors` | 2.0.1 | MIT |
| `husky` | 9.1.7 | MIT |
| `iconv-lite` | 0.4.24 | MIT |
| `ieee754` | 1.2.1 | BSD-3-Clause |
| `ignore` | 5.3.2, 7.0.17 | MIT |
| `import-fresh` | 3.3.1 | MIT |
| `import-meta-resolve` | 4.2.0 | MIT |
| `imurmurhash` | 0.1.4 | MIT |
| `inherits` | 2.0.4 | ISC |
| `ini` | 6.0.0 | ISC |
| `internmap` | 2.0.3 | ISC |
| `ioredis` | 5.11.1 | MIT |
| `ipaddr.js` | 1.9.1 | MIT |
| `is-arrayish` | 0.2.1 | MIT |
| `is-binary-path` | 2.1.0 | MIT |
| `is-core-module` | 2.18.0 | MIT |
| `is-extglob` | 2.1.1 | MIT |
| `is-fullwidth-code-point` | 3.0.0 | MIT |
| `is-glob` | 4.0.3 | MIT |
| `is-number` | 7.0.0 | MIT |
| `is-obj` | 2.0.0 | MIT |
| `is-plain-obj` | 4.1.0 | MIT |
| `isexe` | 2.0.0 | ISC |
| `iterare` | 1.2.1 | ISC |
| `jiti` | 1.21.7, 2.6.1, 2.7.0 | MIT |
| `jose` | 6.2.18 | MIT |
| `js-tokens` | 4.0.0 | MIT |
| `js-yaml` | 4.3.2 | MIT |
| `jsesc` | 3.1.0 | MIT |
| `json-buffer` | 3.0.1 | MIT |
| `json-parse-even-better-errors` | 2.3.1 | MIT |
| `json-schema-traverse` | 0.4.1, 1.0.0 | MIT |
| `json-stable-stringify-without-jsonify` | 1.0.1 | MIT |
| `json5` | 2.2.3 | MIT |
| `keyv` | 4.5.4 | MIT |
| `levn` | 0.4.1 | MIT |
| `lightningcss` | 1.33.0 | MPL-2.0 |
| `lightningcss-linux-x64-gnu` | 1.33.0 | MPL-2.0 |
| `lilconfig` | 3.1.5 | MIT |
| `lines-and-columns` | 1.2.4 | MIT |
| `locate-path` | 6.0.0 | MIT |
| `lodash` | 4.18.1 | MIT |
| `lodash.merge` | 4.6.2 | MIT |
| `loose-envify` | 1.4.0 | MIT |
| `lru-cache` | 5.1.1 | ISC |
| `lucide-react` | 0.577.0 | ISC |
| `luxon` | 3.7.2 | MIT |
| `magic-string` | 0.30.21 | MIT |
| `math-intrinsics` | 1.1.0 | MIT |
| `media-typer` | 0.3.0 | MIT |
| `meow` | 13.2.0 | MIT |
| `merge-descriptors` | 1.0.3 | MIT |
| `merge2` | 1.4.1 | MIT |
| `methods` | 1.1.2 | MIT |
| `micromatch` | 4.0.8 | MIT |
| `mime` | 1.6.0, 2.6.0 | MIT |
| `mime-db` | 1.52.0 | MIT |
| `mime-types` | 2.1.35 | MIT |
| `minimatch` | 3.1.5 | ISC |
| `minimist` | 1.2.8 | MIT |
| `ms` | 2.0.0, 2.1.3 | MIT |
| `msgpackr` | 2.0.5 | MIT |
| `msgpackr-extract` | 3.0.7 | MIT |
| `multer` | 2.5.0 | MIT |
| `mz` | 2.7.0 | MIT |
| `nanoid` | 3.3.20 | MIT |
| `natural-compare` | 1.4.0 | MIT |
| `negotiator` | 0.6.3 | MIT |
| `node-abort-controller` | 3.1.1 | MIT |
| `node-addon-api` | 8.9.2 | MIT |
| `node-fetch` | 2.7.0 | MIT |
| `node-fetch-native` | 1.6.7 | MIT |
| `node-gyp-build` | 4.8.4 | MIT |
| `node-gyp-build-optional-packages` | 5.2.2 | MIT |
| `node-releases` | 2.0.66 | MIT |
| `nodemailer` | 10.6.1 | MIT-0 |
| `normalize-path` | 3.0.0 | MIT |
| `nypm` | 0.6.12 | MIT |
| `object-assign` | 4.1.1 | MIT |
| `object-hash` | 3.0.0 | MIT |
| `object-inspect` | 1.14.0 | MIT |
| `obug` | 2.2.1 | MIT |
| `ohash` | 2.0.12 | MIT |
| `on-exit-leak-free` | 2.1.2 | MIT |
| `on-finished` | 2.4.2 | MIT |
| `once` | 1.4.0 | ISC |
| `optionator` | 0.9.4 | MIT |
| `p-limit` | 3.1.0 | MIT |
| `p-locate` | 5.0.0 | MIT |
| `parent-module` | 1.0.1 | MIT |
| `parse-json` | 5.2.0 | MIT |
| `parseurl` | 1.3.3 | MIT |
| `path-exists` | 4.0.0 | MIT |
| `path-key` | 3.1.1 | MIT |
| `path-parse` | 1.0.7 | MIT |
| `path-to-regexp` | 0.1.13, 3.3.0 | MIT |
| `pathe` | 2.0.3 | MIT |
| `perfect-debounce` | 1.0.0 | MIT |
| `picocolors` | 1.1.1 | ISC |
| `picomatch` | 2.3.2, 4.0.7 | MIT |
| `pino` | 10.4.0 | MIT |
| `pino-abstract-transport` | 3.0.0 | MIT |
| `pino-http` | 11.0.0 | MIT |
| `pino-std-serializers` | 7.1.0 | MIT |
| `pirates` | 4.0.7 | MIT |
| `pkg-types` | 2.4.0 | MIT |
| `playwright` | 1.65.1 | Apache-2.0 |
| `playwright-core` | 1.65.1 | Apache-2.0 |
| `postcss` | 8.5.34 | MIT |
| `postcss-import` | 15.1.0 | MIT |
| `postcss-js` | 4.1.0 | MIT |
| `postcss-load-config` | 6.0.1 | MIT |
| `postcss-nested` | 6.2.0 | MIT |
| `postcss-selector-parser` | 6.1.6 | MIT |
| `postcss-value-parser` | 4.2.0 | MIT |
| `prelude-ls` | 1.2.1 | MIT |
| `prettier` | 3.10.1 | MIT |
| `prisma` | 6.19.0 | Apache-2.0 |
| `process-warning` | 5.1.1 | MIT |
| `prop-types` | 15.8.1 | MIT |
| `proxy-addr` | 2.0.8 | MIT |
| `punycode` | 2.3.1 | MIT |
| `pure-rand` | 6.1.0, 8.4.2 | MIT |
| `qs` | 6.16.2, 6.17.1 | BSD-3-Clause |
| `queue-microtask` | 1.2.3 | MIT |
| `quick-format-unescaped` | 4.0.4 | MIT |
| `range-parser` | 1.2.1 | MIT |
| `raw-body` | 2.5.3 | MIT |
| `rc9` | 2.1.2 | MIT |
| `react` | 18.3.1 | MIT |
| `react-dom` | 18.3.1 | MIT |
| `react-hook-form` | 7.92.0 | MIT |
| `react-is` | 16.13.1, 18.3.1 | MIT |
| `react-refresh` | 0.17.0 | MIT |
| `react-remove-scroll` | 2.7.2 | MIT |
| `react-remove-scroll-bar` | 2.3.8 | MIT |
| `react-router` | 7.18.7 | MIT |
| `react-router-dom` | 7.18.7 | MIT |
| `react-smooth` | 4.0.4 | MIT |
| `react-style-singleton` | 2.2.3 | MIT |
| `react-transition-group` | 4.4.5 | BSD-3-Clause |
| `read-cache` | 1.0.2 | MIT |
| `readdirp` | 3.6.0, 4.1.2 | MIT |
| `real-require` | 1.0.0 | MIT |
| `recharts` | 2.15.4 | MIT |
| `recharts-scale` | 0.4.5 | MIT |
| `redis-errors` | 1.2.0 | MIT |
| `redis-parser` | 3.0.0 | MIT |
| `reflect-metadata` | 0.2.2 | Apache-2.0 |
| `require-directory` | 2.1.1 | MIT |
| `require-from-string` | 2.0.2 | MIT |
| `resolve` | 1.22.14 | MIT |
| `resolve-from` | 4.0.0, 5.0.0 | MIT |
| `reusify` | 1.1.0 | MIT |
| `rollup` | 4.69.0 | MIT |
| `run-parallel` | 1.2.0 | MIT |
| `rxjs` | 7.8.2 | Apache-2.0 |
| `safe-buffer` | 5.2.1 | MIT |
| `safe-stable-stringify` | 2.5.0 | MIT |
| `safer-buffer` | 2.1.2 | MIT |
| `scheduler` | 0.23.2 | MIT |
| `semver` | 6.3.2, 7.8.5, 7.8.6 | ISC |
| `send` | 0.19.2 | MIT |
| `serve-static` | 1.16.3 | MIT |
| `set-cookie-parser` | 2.7.3 | MIT |
| `setprototypeof` | 1.2.0 | ISC |
| `shebang-command` | 2.0.0 | MIT |
| `shebang-regex` | 3.0.0 | MIT |
| `side-channel` | 1.1.1 | MIT |
| `side-channel-list` | 1.0.1 | MIT |
| `side-channel-map` | 1.0.1 | MIT |
| `side-channel-weakmap` | 1.0.2 | MIT |
| `siginfo` | 2.0.0 | ISC |
| `sonic-boom` | 4.2.1 | MIT |
| `source-map-js` | 1.2.4 | BSD-3-Clause |
| `split2` | 4.2.0 | ISC |
| `stackback` | 0.0.2 | MIT |
| `standard-as-callback` | 2.1.0 | MIT |
| `statuses` | 2.0.2 | MIT |
| `std-env` | 4.3.0 | MIT |
| `streamsearch` | 1.1.0 | MIT |
| `string-width` | 4.2.3 | MIT |
| `strip-ansi` | 6.0.1 | MIT |
| `strip-json-comments` | 3.1.1 | MIT |
| `strtok3` | 10.8.0 | MIT |
| `sucrase` | 3.35.1 | MIT |
| `superagent` | 10.4.2 | MIT |
| `supertest` | 7.3.2 | MIT |
| `supports-color` | 7.2.0 | MIT |
| `supports-preserve-symlinks-flag` | 1.0.0 | MIT |
| `swagger-ui-dist` | 5.17.14 | Apache-2.0 |
| `tailwindcss` | 3.4.19 | MIT |
| `thenify` | 3.3.1 | MIT |
| `thenify-all` | 1.6.0 | MIT |
| `thread-stream` | 4.2.1 | MIT |
| `tiny-invariant` | 1.3.3 | MIT |
| `tinybench` | 2.9.0 | MIT |
| `tinyexec` | 1.4.0 | MIT |
| `tinyglobby` | 0.2.17 | MIT |
| `tinyrainbow` | 3.2.0 | MIT |
| `to-regex-range` | 5.0.1 | MIT |
| `toidentifier` | 1.0.1 | MIT |
| `token-types` | 6.2.0 | MIT |
| `tr46` | 0.0.3 | MIT |
| `ts-api-utils` | 2.5.0 | MIT |
| `ts-interface-checker` | 0.1.13 | Apache-2.0 |
| `tslib` | 2.8.1, 2.9.1 | 0BSD |
| `turbo` | 2.11.13 | MIT |
| `type-check` | 0.4.0 | MIT |
| `type-is` | 1.6.18 | MIT |
| `typescript` | 5.9.3 | Apache-2.0 |
| `typescript-eslint` | 8.74.0 | MIT |
| `uid` | 2.0.2 | MIT |
| `uint8array-extras` | 1.6.0 | MIT |
| `undici-types` | 6.21.0 | MIT |
| `unpipe` | 1.0.0 | MIT |
| `update-browserslist-db` | 1.4.0 | MIT |
| `uri-js` | 4.4.1 | BSD-2-Clause |
| `use-callback-ref` | 1.3.3 | MIT |
| `use-sidecar` | 1.1.3 | MIT |
| `util-deprecate` | 1.0.2 | MIT |
| `utils-merge` | 1.0.1 | MIT |
| `vary` | 1.1.2 | MIT |
| `victory-vendor` | 36.9.2 | MIT AND ISC |
| `vite` | 6.4.6 | MIT |
| `vitest` | 4.1.12 | MIT |
| `webidl-conversions` | 3.0.1 | BSD-2-Clause |
| `whatwg-url` | 5.0.0 | MIT |
| `which` | 2.0.2 | ISC |
| `why-is-node-running` | 2.3.0 | MIT |
| `word-wrap` | 1.2.5 | MIT |
| `wrap-ansi` | 7.0.0 | MIT |
| `wrappy` | 1.0.2 | ISC |
| `y18n` | 5.0.8 | ISC |
| `yallist` | 3.1.1 | ISC |
| `yargs` | 17.7.3 | MIT |
| `yargs-parser` | 21.1.1 | ISC |
| `yocto-queue` | 0.1.0 | MIT |
| `zod` | 4.6.7 | MIT |


The Kazlytics public site and workspace self-host the Latin Inter variable font from Google Fonts under the SIL Open Font License 1.1. The license ships with the font. [Inter license](../apps/web/public/kazlytics/inter-license.txt)

Optional Turnstile verifies the support form through Cloudflare Siteverify. Optional Google Analytics loads only after analytics consent. Neither requires a new runtime package.

## Release verification tools

| Tool | Version | License | Use |
| --- | --- | --- | --- |
| [Gitleaks](https://github.com/gitleaks/gitleaks) | 8.28.0 | MIT | Source scan in CI |
| [Grafana k6](https://github.com/grafana/k6) | 1.2.3 | AGPL-3.0 | Search load test in CI and local QA |
| [Lighthouse](https://github.com/GoogleChrome/lighthouse) | 13.6.0 | Apache-2.0 | Local public-page performance measurements |

The standalone image bundles the [PostgreSQL 16](https://www.postgresql.org/about/licence/) runtime under the PostgreSQL License, [Redis 7.2](https://github.com/redis/redis/blob/7.2/COPYING) under BSD-3-Clause, [NGINX Open Source](https://nginx.org/LICENSE) under BSD-2-Clause, and [Mailpit 1.27](https://github.com/axllent/mailpit/blob/v1.27.0/LICENSE) under MIT. Mailpit is used for local email testing.
