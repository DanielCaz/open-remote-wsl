# Tech Stack

- Language: TypeScript 5 (`strict`, plus `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, `noImplicitOverride`). Target ES2020, CommonJS modules.
- Platform: VS Code extension API (`engines.vscode ^1.70.2`), `extensionKind: ["ui"]`, proposed APIs `resolvers` and `contribViewsRemote`. Node types are `@types/node` 16.
- Bundler: webpack 5 with `ts-loader`. Entry is `src/extension.ts`, output is `out/extension.js`. `vscode` is external.
- Package manager: **Bun** (`bun.lock`). Do not use yarn or npm.
- Lint: ESLint 8 with `@typescript-eslint` and `eslint-plugin-jsdoc` (config in `.eslintrc.json`).
- No test framework is configured.
- Runtime dependencies: none (`package.json` has only `devDependencies`). Node built-ins are used for I/O.

## Commands

```bash
bun install            # install deps; postinstall runs `bun update-dts` to fetch vscode.d.ts and the proposed .d.ts files
bun run compile        # tsc -b (type check, emits to out/)
bun run watch          # tsc -b -w
bun run webpack        # dev bundle
bun run vscode:prepublish   # production bundle (webpack --mode production)
bun run package        # bunx vsce package -> .vsix
bun run update-dts     # refresh vscode.d.ts / vscode.proposed.*.d.ts
bunx eslint src        # lint
```

CI: `.github/workflows/release.yml` is a manual (`workflow_dispatch`) release. It runs `bun ci`, packages the `.vsix`, fails if the `package.json` version already has a GitHub release, then publishes a release tagged `v<version>`. Bump `version` in `package.json` before releasing.

## Code Style

- Single quotes (`@typescript-eslint/quotes`; template literals allowed), semicolons required, `===` only, braces on all control statements (`curly`), `const`/`let` only (`no-var`).
- Class names are PascalCase. No type annotations in JSDoc (`jsdoc/no-types`).
- 4-space indentation in `src/`. Some files under `src/common/` (copied from VS Code) use tabs; keep each file's existing style.
- Throw `Error` objects, not literals (`no-throw-literal`).
- Generated files `vscode.d.ts` and `vscode.proposed.*.d.ts` are git-ignored. Do not edit them by hand.
- Do not add runtime dependencies without a reason: the extension is bundled by webpack and kept small.
