# Tech Stack

- Language: TypeScript (`strict`, plus `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noImplicitOverride`). Target ES2020. `tsconfig.json` uses `module: preserve`, `moduleResolution: bundler`, `isolatedModules` and `noEmit`, and includes `src/` plus the generated `vscode*.d.ts` files.
- Platform: Kiro, whose base is VS Code 1.145.0 and whose extension host runs Node 24. `engines.vscode` is `^1.145.0`, `@types/node` is `^24`, and the API typings come from the `1.145.0` tag of microsoft/vscode. `extensionKind: ["ui"]`, proposed APIs `resolvers` and `contribViewsRemote`.
- Node: `.node-version` pins Node `24.22.2` for local work and CI. ESLint and vsce run on Node through their `node` shebangs, and the bundle verifier is run with `node`. Nothing runs on the Bun runtime, so there is no `@types/bun`.
- Package manager: **Bun** (`bun.lock`). CI pins Bun 1.4.5. Do not use yarn or npm to install. npm must still be on PATH, because vsce runs `vscode:prepublish` through `npm run`.
- Bundler: `bun build`. Entry is `src/extension.ts`, output is the single CommonJS file `out/extension.js` targeting Node. `vscode` is the only external. `bun build` does not type check.
- Type checker: `bun check`, which uses Bun's built-in TypeScript 7 and reads `tsconfig.json`. No script calls `tsc`.
- Lint: ESLint 10 with the flat config `eslint.config.mjs`, `typescript-eslint` 8 and `eslint-plugin-jsdoc` 65. It has correctness rules only. Every rule is `warn` or `off`, so `lint` fails only on parse or config errors.
- `typescript` devDependency: the alias `npm:@typescript/typescript6@^6.0.2`. It is TypeScript 6, installed only to give the linter the compiler API: typescript-eslint and eslint-plugin-jsdoc import `typescript`, and typescript-eslint requires a version below 6.1. Do not upgrade it to 7.
- Formatter: `bun fmt`, configured by `.prettierrc.json` and `.prettierignore`.
- Packager: `@vscode/vsce` 4, run as `vsce package --no-dependencies`. `.vscodeignore` limits the VSIX to `package.json`, `out/extension.js`, `resources/`, `README.md`, `CHANGELOG.md` and `LICENSE.txt`.
- API typings: `@vscode/dts` (the `dts` CLI) downloads `vscode.d.ts` and the proposed `.d.ts` files.
- Bundle smoke test: `scripts/verify-bundle.cjs` loads `out/extension.js` with Node and a stubbed `vscode` module, checks that `activate` and `deactivate` are exported, and fails on any require other than `vscode` or a Node built-in.
- No test framework is configured.
- Runtime dependencies: none (`package.json` has only `devDependencies`). Node built-ins are used for I/O.

## Dependencies

- `overrides` pins `minimatch` to `^11.0.18` under `@vscode/vsce` to pick up a security fix. Bun records nested overrides in `bun.lock`.
- `bun audit` reports zero vulnerabilities. Add an `overrides` entry when a fix lies outside the range a parent package declares.
- `bun outdated` lists only `@types/node` and `typescript`, which are held at Node 24 and TypeScript 6 on purpose. It exits 0 even when it lists packages, so read its output.

## Commands

```bash
bun install                 # install deps; postinstall runs update-dts
bun ci                      # install exactly from bun.lock (used by CI)
bun run update-dts          # download vscode.d.ts and vscode.proposed.*.d.ts from the 1.145.0 tag
bun run clean               # delete out/
bun run bundle              # base bun build command; build, watch and vscode:prepublish append flags to it
bun run build               # development bundle with linked sourcemap out/extension.js.map
bun run watch               # rebuild the development bundle on every change under src/
bun run vscode:prepublish   # clean, then minified bundle without sourcemap (vsce runs it)
bun run verify:bundle       # smoke test out/extension.js under Node
bun run typecheck           # bun check
bun run lint                # eslint src
bun run format              # bun fmt: rewrite files to the formatting rules
bun run format:check        # bun fmt --check: list unformatted files, exit 1 if any
bun run package             # vsce package --no-dependencies -> .vsix
```

Do not add scripts named `check` or `fmt`: `bun check` and `bun fmt` would run those scripts instead of the built-in commands.

F5 (the "Extension" launch configuration) runs the `watch` task from `.vscode/tasks.json`. `watch` depends on a one-shot `build` task, so the launch starts from a fresh bundle, and `watch` then rebuilds in the background. The F5 loop reports bundling errors only; run `typecheck` and `lint` for type and lint errors.

## CI

- `.github/workflows/ci.yml` runs on every pull request to `main`. Its token has read-only `contents` access, a new push cancels the run in progress for that pull request, and it publishes nothing.
- `.github/workflows/release.yml` runs on manual dispatch (`workflow_dispatch`). It runs the same checks, fails if the `package.json` version already has a GitHub release, then publishes a release tagged `v<version>` with the `.vsix`. Bump `version` in `package.json` before releasing.
- Both workflows install Node from `.node-version` and Bun 1.4.5, then run `bun ci`, `format:check`, `typecheck`, `lint`, `package` and `verify:bundle` in that order. Any failing step stops the job.
- Both jobs set `timeout-minutes: 15`, because `dts dev` (run by `postinstall`) hangs instead of exiting when a download fails.
- The setup and check steps are duplicated in the two files. Change them together.

## Code Style

- `bun fmt` enforces formatting from `.prettierrc.json`: single quotes, semicolons, 4-space indentation with spaces, print width 120, and 2-space indentation for `*.json`, `*.jsonc`, `*.yml`, `*.yaml` and `*.md`. Other options are Prettier 3 defaults. CI fails on unformatted files, so run `bun run format` before committing.
- `.prettierignore` excludes `out/`, `node_modules/`, `.kiro/`, `bun.lock`, the generated `vscode*.d.ts` files and `*.vsix`.
- ESLint checks correctness: `===` only (`eqeqeq`), braces on all control statements (`curly`), `const`/`let` only (`no-var`), throw `Error` objects, not literals (`no-throw-literal`), PascalCase class names, and no type annotations in JSDoc (`jsdoc/no-types`).
- Generated files `vscode.d.ts` and `vscode.proposed.*.d.ts` are git-ignored. Do not edit them by hand.
- Do not add runtime dependencies without a reason: the extension is bundled into one file and kept small.
