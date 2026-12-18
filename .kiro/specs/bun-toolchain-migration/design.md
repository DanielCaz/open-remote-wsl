# Design Document: bun-toolchain-migration

## Overview

This design replaces the extension's 2023 build toolchain with a Bun-based one aimed at Kiro (VS Code 1.145.0, Node 24). The extension's source code and runtime behavior stay the same. Only the build, check and packaging configuration change, apart from whitespace and quote changes made by the formatter.

| Concern                     | Before                                     | After                                                   |
| --------------------------- | ------------------------------------------ | ------------------------------------------------------- |
| Bundler                     | webpack 5.88 + ts-loader + webpack-cli 5   | `bun build`                                             |
| Type checker                | `tsc -b` (TypeScript 5.2, emits to `out/`) | `bun check` (TypeScript 7 rules, no emit)               |
| Compiler API for lint tools | TypeScript 5.2                             | TypeScript 6 via `npm:@typescript/typescript6` alias    |
| Linter                      | ESLint 8 + `.eslintrc.json`                | ESLint 10 + `eslint.config.mjs`, correctness rules only |
| Formatter                   | none (lint style rules)                    | `bun fmt` + `.prettierrc.json`                          |
| Packager                    | `bunx vsce` (deprecated name)              | `@vscode/vsce` 4 devDependency                          |
| API types                   | `bunx vscode-dts` from `main`              | `@vscode/dts` pinned to tag `1.145.0`                   |
| Host target                 | `engines.vscode ^1.70.2`, `@types/node` 16 | `^1.145.0`, `@types/node` 24                            |
| Node for tools              | whatever is on PATH / runner               | `.node-version` = `24.22.2`                             |
| Load check                  | none                                       | `scripts/verify-bundle.cjs`                             |
| Pull request checks         | none                                       | `.github/workflows/ci.yml` on PRs to `main`             |

### Key decisions

1. **`--outdir out`, not `--outfile`.** With Bun 1.4.5, `--outfile out/extension.js --sourcemap=linked` writes the bundle and sourcemap into `src/`. With `--outdir out`, Bun names the bundle after the entry point (`out/extension.js`) and writes `out/extension.js.map` next to it. The sourcemap's `sources` are `../src/*.ts`, which the debugger resolves.
2. **A smoke test guards the experimental CJS output.** Bun labels `--format cjs` experimental. VS Code loads `main` with `require()` and reads `activate` and `deactivate` from `module.exports`. A probe build loaded under Node with both exports present, and its only requires were `vscode`, `child_process`, `crypto`, `fs` and `path`. `scripts/verify-bundle.cjs` turns that check into a gate that runs locally and in CI.
3. **`bun check` is the only type checker.** It reads `tsconfig.json`, applies TypeScript 7.0.2's rules and needs no `typescript` package. `bun build` does not type check, so type errors are caught by `bun run typecheck`, the editor, and CI. Neither `bun check` nor `bun fmt` has a watch mode for this purpose, so the F5 loop shows bundling errors only.
4. **TypeScript 6 is installed only for lint tooling.** typescript-eslint 8 supports `typescript <6.1.0`, and it and eslint-plugin-jsdoc `import 'typescript'`. The alias `"typescript": "npm:@typescript/typescript6@^6.0.2"` provides the 6.0 API, as the TypeScript 7 release post recommends. Its `latest` tag stays on 6, so `bun outdated` does not suggest 7. No script calls `tsc` or `tsc6`.
5. **Kiro's runtime sets the type targets.** Kiro 1.7.25's `product.json` declares `vsCodeVersion: 1.145.0`, it ships Electron 44, and its own `@types/node` is `24.x`. A probe with `@types/node@24` and the new tsconfig reported no type errors in 175 files.
6. **Script names avoid Bun's built-in commands.** `bun check` runs a project's `check` script if one exists, and `bun fmt` runs a `fmt` script. The scripts are named `typecheck`, `format` and `format:check` so that the built-in commands never call back into a script.
7. **No `@types/bun`.** Nothing runs on Bun's runtime. Tools whose CLIs declare a `node` shebang (ESLint, vsce) run on Node through `bun run`, and the verifier is invoked with `node` explicitly.
8. **`clean` uses Node, not `rm -rf`.** vsce runs `vscode:prepublish` through `npm run`, which uses `cmd.exe` on Windows. `node -e "require('node:fs').rmSync(...)"` works with every shell.
9. **The PR workflow repeats the release checks in its own file.** `ci.yml` runs the same setup and check steps as `release.yml`, including `package`, so `.vscodeignore` mistakes and vsce failures surface before merge. Sharing the steps through a reusable workflow (`workflow_call`) would remove the duplication, but it would also restructure `release.yml`, and Requirement 10.5 keeps its release steps unchanged. The duplicated block is eight steps, and both files pin Bun 1.4.5 and read `.node-version`, so the pins cannot drift apart without a visible diff.

## Architecture

```mermaid
flowchart LR
    subgraph Source
        SRC[src/**/*.ts]
        DTS[vscode*.d.ts<br/>tag 1.145.0]
    end
    subgraph Checks
        FMT[bun fmt --check<br/>.prettierrc.json]
        TC[bun check<br/>tsconfig.json]
        LINT[eslint src<br/>eslint.config.mjs<br/>+ TS 6 API]
    end
    subgraph Build
        BB[bun build<br/>cjs / node / external vscode]
        OUT[out/extension.js]
        VB[node scripts/verify-bundle.cjs]
    end
    subgraph Ship
        VSCE[vsce package --no-dependencies]
        VSIX[open-remote-wsl-x.y.z.vsix]
    end
    DTSF[dts dev 1.145.0<br/>dts 1.145.0] --> DTS
    SRC --> FMT
    SRC --> TC
    DTS --> TC
    SRC --> LINT
    SRC --> BB --> OUT --> VB
    VSCE -- runs vscode:prepublish --> BB
    OUT --> VSCE --> VSIX
```

### Release workflow sequence

```mermaid
sequenceDiagram
    participant GH as GitHub Actions
    participant Node as setup-node (.node-version)
    participant Bun as setup-bun (1.4.5)
    GH->>GH: actions/checkout
    GH->>Node: install Node 24.22.2
    GH->>Bun: install Bun 1.4.5
    GH->>GH: bun ci (postinstall: update-dts)
    GH->>GH: bun run format:check
    GH->>GH: bun run typecheck
    GH->>GH: bun run lint
    GH->>GH: bun run package (vscode:prepublish → minified bundle)
    GH->>GH: bun run verify:bundle
    GH->>GH: existing version check + GitHub release
    Note over GH: Any failing step stops the job before the release step
```

## Components and Interfaces

### package.json

`devDependencies` (final):

```json
{
  "@types/node": "^24",
  "@vscode/dts": "^0.4.1",
  "@vscode/vsce": "^4",
  "eslint": "^10",
  "eslint-plugin-jsdoc": "^65",
  "typescript": "npm:@typescript/typescript6@^6.0.2",
  "typescript-eslint": "^8"
}
```

Implementation installs the exact current versions with `bun add -d`, which writes caret ranges. `dependencies` stays absent.

`engines`:

```json
{ "vscode": "^1.145.0" }
```

`scripts` (final):

| Script              | Command                                                                                | Purpose                                                |
| ------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `postinstall`       | `bun run update-dts`                                                                   | Fetch API type files after install                     |
| `update-dts`        | `dts dev 1.145.0 && dts 1.145.0`                                                       | Download proposed and stable API types for Kiro's base |
| `clean`             | `node -e "require('node:fs').rmSync('out',{recursive:true,force:true})"`               | Remove `out/`                                          |
| `bundle`            | `bun build src/extension.ts --outdir out --target node --format cjs --external vscode` | Base bundle command, extended by flags                 |
| `build`             | `bun run bundle --sourcemap=linked`                                                    | Development bundle with sourcemap                      |
| `watch`             | `bun run bundle --sourcemap=linked --watch --no-clear-screen`                          | Rebuild on change (F5 loop)                            |
| `vscode:prepublish` | `bun run clean && bun run bundle --minify`                                             | Minified bundle without sourcemap, run by vsce         |
| `verify:bundle`     | `node scripts/verify-bundle.cjs`                                                       | Smoke test of `out/extension.js`                       |
| `typecheck`         | `bun check`                                                                            | Type check with TypeScript 7 rules                     |
| `lint`              | `eslint src`                                                                           | Correctness lint                                       |
| `format`            | `bun fmt`                                                                              | Rewrite files to the Formatting_Rules                  |
| `format:check`      | `bun fmt --check`                                                                      | List unformatted files, exit 1 if any                  |
| `package`           | `vsce package --no-dependencies`                                                       | Build the VSIX                                         |

Removed scripts: `webpack`, `compile`, and the tsc-based `watch`.

`bun run <script> <flags>` appends the flags to the script's command, which is how `build`, `watch` and `vscode:prepublish` extend `bundle`.

### tsconfig.json

```jsonc
{
  "compilerOptions": {
    "target": "es2020",
    "lib": [
      /* unchanged granular ES2016–ES2020 list */
    ],
    "module": "preserve",
    "moduleResolution": "bundler",
    "types": ["node"],
    "noEmit": true,
    "isolatedModules": true,
    "strict": true,
    "exactOptionalPropertyTypes": false,
    "useUnknownInCatchVariables": false,
    "alwaysStrict": true,
    "noImplicitAny": true,
    "noImplicitReturns": true,
    "noImplicitOverride": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "forceConsistentCasingInFileNames": true,
    "esModuleInterop": true,
  },
  "include": ["src", "vscode.d.ts", "vscode.proposed.*.d.ts"],
}
```

- `module: commonjs` used to imply `node10` resolution, which TypeScript 7 rejects. `preserve` + `bundler` describes code that a bundler consumes and that is never emitted by tsc.
- `rootDir`, `outDir` and `sourceMap` are removed because nothing is emitted.
- An explicit `include` keeps `scripts/*.cjs` and `eslint.config.mjs` out of the type check and lists the API_Type_Files on purpose.
- `esModuleInterop: true` and `alwaysStrict: true` are values that TypeScript 7 still accepts.

### Bundle_Verifier (`scripts/verify-bundle.cjs`)

A CommonJS Node script with no dependencies, run with `node`.

```text
usage: node scripts/verify-bundle.cjs [bundlePath]
       bundlePath defaults to <repo>/out/extension.js
exit 0: all checks passed, prints "verify-bundle: OK (<bundlePath>) requires: <sorted list>"
exit 1: a check failed, prints "verify-bundle: FAIL - <reason>" to stderr
```

Internal functions:

```js
/** Returns every string-literal specifier passed to require() in the source. */
function collectStaticRequires(source /* string */) /* string[] */
// regex: /\brequire\(\s*(['"`])([^'"`]+)\1\s*\)/g

/** True when the specifier is 'vscode' or a Node built-in (module.isBuiltin). */
function isAllowedRequire(specifier /* string */) /* boolean */

/** Recursive Proxy: every property read returns another stub, and calls or constructs return a stub. */
function createVscodeStub() /* object */

/**
 * Installs a Module._load hook that returns the vscode stub and records each request whose
 * parent module is the bundle, requires the bundle, then restores the original Module._load.
 */
function loadBundle(bundlePath /* string */) /* { exports: object, requests: string[] } */

function main() /* never returns; calls process.exit */
```

Check order in `main()`:

1. Resolve `bundlePath` (argument or default) to an absolute path. If the file is missing, fail with `bundle not found: <path>` (Req 2.5).
2. Read the source and run `collectStaticRequires` on it.
3. Run `loadBundle`. If `require()` throws, fail with `bundle threw while loading: <message>`.
4. Check that `exports.activate` and `exports.deactivate` are functions. Otherwise fail with `missing export: activate` or `missing export: deactivate` (Req 2.2).
5. Combine the static and runtime requests into one set. Any specifier that fails `isAllowedRequire` fails the check with `disallowed require: <spec>` (Req 2.3). Relative requires such as `./foo` fail this check, which catches a bundle that did not inline local modules.
6. Print OK and exit 0 (Req 2.6).

The verifier never calls `activate`. Activation needs a real extension host and a Windows WSL environment, so the manual check in Requirement 8.5 covers it.

### eslint.config.mjs

```js
// @ts-check
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import jsdoc from "eslint-plugin-jsdoc";

export default defineConfig([
  globalIgnores(["out/", "node_modules/", "**/*.d.ts"]),
  {
    files: ["src/**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2020,
      sourceType: "module",
    },
    plugins: { "@typescript-eslint": tseslint.plugin, jsdoc },
    rules: {
      // every non-formatting rule from .eslintrc.json, same severity (see table)
    },
  },
]);
```

Rule migration (all rules exist in ESLint 10.17 / typescript-eslint 8.76 / eslint-plugin-jsdoc 65.8 according to the probe):

| Rule                                                                                                                                                                                                                                                                                                                   | Action                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `constructor-super`, `curly`, `eqeqeq`, `no-buffer-constructor`, `no-caller`, `no-case-declarations`, `no-debugger`, `no-duplicate-case`, `no-duplicate-imports`, `no-eval`, `no-async-promise-executor`, `no-new-wrappers`, `no-sparse-arrays`, `no-throw-literal`, `no-unsafe-finally`, `no-unused-labels`, `no-var` | keep, `warn`                     |
| `no-redeclare`                                                                                                                                                                                                                                                                                                         | keep, `off`                      |
| `no-restricted-globals`                                                                                                                                                                                                                                                                                                | keep, `warn`, same name list     |
| `jsdoc/no-types`                                                                                                                                                                                                                                                                                                       | keep, `warn`                     |
| `@typescript-eslint/naming-convention`                                                                                                                                                                                                                                                                                 | keep, `warn`, class → PascalCase |
| `semi`, `quotes`, `no-extra-semi`, `@typescript-eslint/semi`, `@typescript-eslint/quotes`, `@typescript-eslint/member-delimiter-style`                                                                                                                                                                                 | drop (handled by the Formatter)  |

`no-buffer-constructor` is deprecated in ESLint 10 but still runs. It is kept, as Req 6.3 requires, and ESLint may print a deprecation notice for it.

All kept rules are `warn` or `off`, so the Linter exits non-zero only on parse errors or config errors (Req 6.9). Req 6.8 requires zero errors. Warnings are fixed when the fix doesn't change behavior. Any that remain are listed in the task report.

### Formatter configuration

`.prettierrc.json`:

```json
{
  "singleQuote": true,
  "semi": true,
  "tabWidth": 4,
  "useTabs": false,
  "printWidth": 120,
  "overrides": [
    {
      "files": ["*.json", "*.jsonc", "*.yml", "*.yaml", "*.md"],
      "options": { "tabWidth": 2 }
    }
  ]
}
```

Options not listed keep Prettier 3 defaults, including `trailingComma: "all"`, `arrowParens: "always"`, `bracketSpacing: true` and `endOfLine: "lf"`.

`.prettierignore`:

```text
out/
node_modules/
.kiro/
bun.lock
vscode.d.ts
vscode.proposed.*.d.ts
*.vsix
```

`.kiro/` is excluded so that `bun fmt` never rewrites spec or steering Markdown.

### Dev_Loop (`.vscode/tasks.json`, `.vscode/launch.json`)

`tasks.json`:

```jsonc
{
  "version": "2.0.0",
  "tasks": [
    {
      "label": "build",
      "type": "shell",
      "command": "bun run build",
      "presentation": { "reveal": "silent" },
      "problemMatcher": {
        "owner": "bun-build",
        "fileLocation": "absolute",
        "pattern": [
          { "regexp": "^error: (.*)$", "message": 1 },
          {
            "regexp": "^\\s+at (.+):(\\d+):(\\d+)$",
            "file": 1,
            "line": 2,
            "column": 3,
          },
        ],
      },
    },
    {
      "label": "watch",
      "type": "shell",
      "command": "bun run watch",
      "isBackground": true,
      "dependsOn": ["build"],
      "presentation": { "reveal": "never" },
      "group": { "kind": "build", "isDefault": true },
      "problemMatcher": {
        "owner": "bun-build",
        "fileLocation": "absolute",
        "pattern": [
          /* same as build */
        ],
        "background": {
          "activeBegins": true,
          "beginsPattern": "(?!)",
          "endsPattern": "^(Bundled \\d+ modules|error: )",
        },
      },
    },
  ],
}
```

`bun build --watch` prints no line when a rebuild starts. It prints `Bundled N modules in Xms` when a build succeeds and `error: …` followed by `    at <abs path>:<line>:<col>` when one fails. A matcher that uses the same line as begin and end does not work in VS Code 1.145.0: a begin match is skipped while the matcher is active, so successive builds alternate between ending and starting a busy period. After every odd-numbered rebuild the task stays busy until the next one, and an F5 in that state waits for the next save. Lines consumed as begin or end are also not passed to the error pattern.

The Dev_Loop therefore uses the fallback:

- `build` is a non-background task. F5 waits for it to exit, so the launch always starts from a fresh bundle (Req 3.3). Its errors are reported through the same pattern, and `reveal: silent` shows the terminal only on failure.
- `watch` depends on `build`. It starts active and goes idle at its first `Bundled` or `error:` line, which releases the launch. `beginsPattern` never matches, so rebuilds never mark the task busy again. An F5 while `watch` runs launches at once. Rebuild errors reach the error pattern and appear in Problems.
- Known limits: per-rebuild busy tracking is dropped, so a rebuild error stays in Problems after it is fixed, until the next `build` run or until `watch` stops. If `build` fails, `watch` does not start and the launch waits until the user picks Abort or Debug Anyway on the "Waiting for preLaunchTask" notification.

`launch.json`: set `preLaunchTask` to `watch` and keep `outFiles: ["${workspaceFolder}/out/**/*.js"]`. The linked sourcemap maps breakpoints in `src/**/*.ts` to the bundle (Req 3.4).

### .vscodeignore

```text
.github/**
.vscode/**
.kiro/**
node_modules/**
src/**
scripts/**
build/**
docs/**
out/**/*.map
.gitignore
.gitpod.yml
.node-version
.prettierrc.json
.prettierignore
eslint.config.mjs
tsconfig.json
bun.lock
package.insiders.json
vscode.d.ts
vscode.proposed.*.d.ts
*.vsix
```

This drops the `webpack.config.js`, `.eslintrc.json` and `.eslintignore` entries and adds `.kiro/**`, which the current VSIX ships by mistake. With `--no-dependencies`, `vsce ls` must list only `package.json`, `out/extension.js`, `resources/icon.png`, `README.md`, `CHANGELOG.md` and `LICENSE.txt` (Req 8.4).

### Release_Workflow (`.github/workflows/release.yml`)

The `release` job gets `timeout-minutes: 15`, because `dts dev` hangs instead of exiting when a download fails:

```yaml
jobs:
  release:
    runs-on: ubuntu-latest
    timeout-minutes: 15
```

New steps go before the existing "Package extension" step:

```yaml
- uses: actions/checkout@v7
- uses: actions/setup-node@v7
  with:
    node-version-file: .node-version
- uses: oven-sh/setup-bun@v2
  with:
    bun-version: 1.4.5
- name: Install dependencies
  run: bun ci
- name: Check formatting
  run: bun run format:check
- name: Type check
  run: bun run typecheck
- name: Lint
  run: bun run lint
- name: Package extension
  id: package_vsix
  run: |
    bun run package
    echo ::set-output name=vsix_path::$(ls *.vsix)
    version=$(jq --raw-output '.version' package.json)
    echo ::set-output name=version::$version
- name: Verify bundle
  run: bun run verify:bundle
# "Ensure new version" and "Create GitHub release" unchanged
```

GitHub Actions stops a job at the first failing step, so a failed check never reaches the release step (Req 10.4). `::set-output` is left as it is (out of scope).

### CI_Workflow (`.github/workflows/ci.yml`)

```yaml
name: CI

on:
  pull_request:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  validate:
    runs-on: ubuntu-latest
    # `dts dev` (postinstall in `bun ci`) hangs instead of exiting when a download fails.
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - name: Install dependencies
        run: bun ci
      - name: Check formatting
        run: bun run format:check
      - name: Type check
        run: bun run typecheck
      - name: Lint
        run: bun run lint
      - name: Package extension
        run: bun run package
      - name: Verify bundle
        run: bun run verify:bundle
```

- `pull_request` with no `types` list runs on `opened`, `synchronize` and `reopened`, which are the three events in Req 13.1.
- `permissions: contents: read` limits `GITHUB_TOKEN` to reading the repository (Req 13.6). Pull requests from forks get a read-only token anyway, and no step needs secrets.
- The concurrency group is keyed on the pull request number, so a new push cancels the previous run for that pull request only (Req 13.5).
- The job has no release, tag or `upload-artifact` step. The `.vsix` stays on the runner and is discarded (Req 13.7).
- `timeout-minutes: 15` bounds the job because `dts dev` hangs instead of exiting when a download fails. `release.yml` sets the same timeout.
- Both workflows use the same action versions: `checkout@v7`, `setup-node@v7` and `setup-bun@v2`. In `release.yml`, `checkout` moves from v4 to v7.
- A failing step fails the job, which GitHub shows as a failed check on the pull request (Req 13.4). Making the check required for merging is a branch-protection setting on GitHub, outside this repository.

### Steering_Doc (`.kiro/steering/tech.md`)

Rewritten sections: Tech Stack (tools from the table in the Overview), Commands (the script table with one-line purposes), the Kiro and Node targets, and CI (`ci.yml` runs the checks on pull requests to `main`; `release.yml` runs the same checks, then publishes a release on manual dispatch). One line explains that `typescript` is TypeScript 6 installed only for the linter's compiler API. The Code Style section changes from lint-enforced quotes and semicolons to "`bun fmt` enforces formatting, configured in `.prettierrc.json`". The note about tab-indented `src/common/` files is removed, because the Formatter converts them. The doc contains conclusions only (Req 12.5).

## Data Models

The migration has no runtime data model. The only structured data are configuration files, described above. The verifier's result is:

```ts
type VerifyResult =
  | { ok: true; bundlePath: string; requires: string[] }
  | { ok: false; reason: string };
```

## Correctness Properties

This feature has no property-based correctness properties. Almost all of it is build, lint, format and CI configuration, which a single run checks. The one new piece of code is the Bundle_Verifier. It classifies a few fixed kinds of input (missing file, load error, missing export, disallowed require), and the example tests in the Testing Strategy cover each one. Generated inputs would not exercise anything beyond those cases, so example, smoke and integration tests replace property tests.

## Error Handling

| Situation                                                                      | Behavior                                                                                                                                   |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun build` syntax or resolve error                                            | Bun prints `error: …` with location and exits non-zero. `package` fails, so CI stops.                                                      |
| Bun writes outputs to an unexpected path                                       | `--outdir` avoids the known `--outfile` + sourcemap issue. `verify:bundle` fails with `bundle not found` if `out/extension.js` is missing. |
| Bun CJS output not loadable or missing exports                                 | `verify:bundle` fails with the load error or `missing export: …`. CI stops before the release.                                             |
| Bundle requires a local file or a package                                      | `verify:bundle` fails with `disallowed require: <spec>`.                                                                                   |
| Type error                                                                     | `bun check` prints `file(line,col): error TSxxxx` and exits non-zero.                                                                      |
| Lint parse or config error                                                     | ESLint exits 1 on a parse error or 2 on a config error, so CI stops.                                                                       |
| Unformatted file                                                               | `bun fmt --check` lists it and exits 1.                                                                                                    |
| `dts` cannot download (network, missing tag)                                   | `dts dev` hangs instead of exiting, so `bun ci` never finishes. `timeout-minutes: 15` on both workflow jobs fails the job. Tag `1.145.0` was confirmed to exist. |
| Vulnerability without an in-range fix                                          | Add an `overrides` entry in `package.json` that pins a patched version, then re-run `bun audit` (Req 11.2).                                |
| `@vscode/vsce`'s optional `@vscode/vsce-sign` install script is blocked by Bun | Packaging does not sign, so this has no effect. It is not added to `trustedDependencies`.                                                  |

## Testing Strategy

Property-based testing is not used. This feature is build and CI configuration plus a small smoke-test script whose behavior is fixed by a few specific inputs. Example, smoke and integration checks fit better:

- **Verifier example tests.** Run with `node` against temporary fixture files outside the repository:
  - a valid CJS fixture that requires `vscode` and `fs` and exports both functions → exit 0
  - a fixture without `deactivate` → exit 1 with `missing export: deactivate`
  - a fixture that requires `./local` → exit 1 with `disallowed require: ./local`
  - a fixture that requires `left-pad` → exit 1
  - a fixture that throws at load → exit 1
  - a nonexistent path → exit 1 with `bundle not found`
- **Baseline check.** The verifier passes on the current webpack bundle before migration, and on the Bun bundle after.
- **Build smoke tests.**
  - `bun run build` produces `out/extension.js` and `out/extension.js.map`, and nothing under `src/`.
  - `bun run vscode:prepublish` produces only `out/extension.js`, minified, with no `.map`.
  - `verify:bundle` passes on both.
- **Type check.** `bun run typecheck` reports no errors. Optionally, `bunx tsc6 --noEmit -p .` agrees with it, which cross-checks TypeScript 6 against 7.
- **Lint.** `bun run lint` reports 0 errors. Warnings are reported.
- **Format.** `bun run format:check` exits 0 after the formatting commit. The formatting commit's diff contains no non-whitespace changes other than quotes, semicolons and trailing commas, checked with `git diff --ignore-all-space --stat` plus a manual review.
- **Packaging.** `bunx vsce ls --no-dependencies` lists exactly the six expected files. `bun run package` writes a `.vsix`.
- **Dependency health.**
  - `bun audit` reports 0 vulnerabilities.
  - `bun outdated` lists only `@types/node` (and possibly the `typescript` alias).
  - `bun pm ls` shows none of the removed packages.
- **Workflow dry run.** Run the shared step sequence locally from a clean `bun ci`. Parse `release.yml` and `ci.yml` with Bun's built-in YAML parser and check the trigger, permissions, concurrency and step order by review, since no workflow linter is in the repo.
- **Pull request check (user).** Open a pull request to `main` after the workflow is merged or pushed on the branch, and confirm the CI check runs and passes. Push a second commit while it runs and confirm the first run is cancelled.
- **Manual checks (user, Windows + Kiro).**
  - F5 starts the Extension Development Host after the first watch build, and a breakpoint in `src/extension.ts` binds.
  - Installing the VSIX in Kiro shows the "Remote-WSL" commands and the "WSL Targets" view, and "Connect to WSL" opens a WSL window (Req 8.5).

### Requirements coverage

| Requirement | Covered by                                                                 |
| ----------- | -------------------------------------------------------------------------- |
| 1.1–1.5     | `bundle`, `build`, `clean`, `vscode:prepublish` scripts; build smoke tests |
| 1.6–1.7     | devDependency removals, `webpack.config.js` deletion; `bun pm ls`          |
| 2.1–2.6     | Bundle_Verifier; verifier example tests                                    |
| 3.1–3.4     | `watch` script, `tasks.json` matcher, `launch.json`; manual F5 check       |
| 4.1–4.5     | `engines`, `@types/node`, `update-dts`, `postinstall`; install run         |
| 5.1–5.7     | `tsconfig.json`, `typecheck` script; type check run                        |
| 6.1–6.9     | `eslint.config.mjs`, dependency changes, file deletions; lint run          |
| 7.1–7.6     | `.prettierrc.json`, `.prettierignore`, `format` scripts; format check      |
| 8.1–8.5     | `package` script, `.vscodeignore`; `vsce ls`; manual Kiro install          |
| 9.1–9.3     | `.node-version`, Node shebangs and `node` invocation; no `@types/bun`      |
| 10.1–10.5   | `release.yml` steps; local CI sequence                                     |
| 11.1–11.4   | `bun audit`, `overrides` if needed, `bun outdated`, no `dependencies`      |
| 12.1–12.6   | `tech.md` rewrite                                                          |
| 13.1–13.7   | `ci.yml` trigger, permissions, concurrency, steps; YAML parse; PR check    |
