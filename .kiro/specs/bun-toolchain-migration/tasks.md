# Implementation Plan

## Overview

Migrate open-remote-wsl from its 2023 webpack/tsc/ESLint 8 toolchain to `bun build`, `bun check`, ESLint 10 with a flat config and `bun fmt`, targeting Kiro's VS Code 1.145.0 engine and Node 24. Each task ends with the checks defined in the design. Tasks are ordered so the extension always has a working build: the bundle smoke test is in place before webpack is removed, and the formatter runs after lint and type checks are green.

## Tasks

- [x] 1. Replace webpack with the Bun bundler
  - [x] 1.1 Write the Bundle_Verifier and its example tests
    - Create `scripts/verify-bundle.cjs` as a CommonJS Node script with no dependencies. Export `collectStaticRequires`, `isAllowedRequire`, `createVscodeStub`, `loadBundle` and `main` for testing.
    - Implement the check order from the design: resolve the optional bundle path (default `out/extension.js`), fail on a missing file, collect static requires, load the bundle with a `Module._load` stub for `vscode`, check `activate`/`deactivate` functions, check that every runtime and static require is `vscode` or a Node built-in, then print OK with the sorted requires and exit 0.
    - Test the verifier with `node` against the current webpack bundle (`bun run vscode:prepublish` first) and against temporary fixtures: valid CJS with `vscode` and `fs` exports (exit 0), missing `deactivate` (exit 1 with `missing export: deactivate`), `require('./local')` and `require('left-pad')` (exit 1 with `disallowed require`), a load-time throw (exit 1), and a nonexistent path (exit 1 with `bundle not found`).
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - [x] 1.2 Add the Bun bundle scripts and the Node-based clean script
    - Add `clean`, `bundle`, `build`, `watch` and `vscode:prepublish` exactly as defined in the design's script table. Add `verify:bundle` as `node scripts/verify-bundle.cjs`.
    - Remove the `webpack` script. Temporarily replace the tsc-based `compile` and `watch` scripts with `compile` set to `tsc --noEmit` and `noEmit: true` in `tsconfig.json`, keeping type checks working until task 3.2 moves them to `bun check`.
    - Run `bun run build` and confirm `out/extension.js` plus `out/extension.js.map` are written and no `extension.js` appears under `src/`. Run `bun run vscode:prepublish` and confirm that only a minified `out/extension.js` remains, with no `.map`. Run `bun run verify:bundle` against both outputs.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.6, 5.3, 5.7, 9.2_
  - [x] 1.3 Rewire the F5 development loop
    - Set the `watch` script to `bun run bundle --sourcemap=linked --watch --no-clear-screen`.
    - Replace the `npm` task in `.vscode/tasks.json` with the shell task, problem matcher and background patterns from the design. Change `preLaunchTask` in `.vscode/launch.json` to `watch` and keep `outFiles`.
    - Start `bun run watch`, edit a file under `src/`, and confirm `out/extension.js` and its map are rewritten on success and that `error:` output is printed on a syntax error.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - [x] 1.4 Remove webpack from dependencies and config
    - Remove `webpack`, `webpack-cli`, `ts-loader` and `@types/webpack` from `package.json` and the lockfile. Delete `webpack.config.js`. Remove the `webpack.config.js` entry from `.vscodeignore` and add the `out/**/*.map`, `scripts/**` and `.kiro/**` entries.
    - Run `bun install` and `bun pm ls`, then confirm that none of the four packages is installed. Build and verify again.
    - _Requirements: 1.6, 1.7_
  - [x] 1.5 Ask the user to verify F5 and breakpoints in Kiro
    - Give the user the Windows/Kiro steps: press F5, confirm the Extension Development Host waits for the first watch build, and confirm a breakpoint in `src/extension.ts` binds. If the same-line background matcher does not release the launch, apply the design's fallback: a non-background `build` task as `dependsOn` before `watch`.
    - _Requirements: 3.2, 3.3, 3.4_
- [x] 2. Checkpoint: the Bun bundle builds, loads and is debuggable
  - Confirm tasks 1.1–1.5 pass. Stop and report before continuing if the Bun CJS bundle fails the verifier or cannot be debugged.
- [x] 3. Target Kiro and type check with bun check
  - [x] 3.1 Pin Node and the Kiro engine and API types
    - Add `.node-version` containing `24.22.2`. Set `engines.vscode` to `^1.145.0` and `@types/node` to `^24`.
    - Install `@vscode/dts` as a devDependency. Set `postinstall` to `bun run update-dts` and `update-dts` to `dts dev 1.145.0 && dts 1.145.0`. Run it and confirm the three API_Type_Files are downloaded for tag `1.145.0`. Confirm that no script invokes `vscode-dts` and that `@types/bun` is absent.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 9.1, 9.3_
  - [x] 3.2 Replace tsc with bun check
    - Rewrite `tsconfig.json` as in the design: `module: preserve`, `moduleResolution: bundler`, `types: ["node"]`, `noEmit: true`, `isolatedModules: true`, explicit `include`, unchanged strictness and `lib`, and no `rootDir`, `outDir` or `sourceMap`.
    - Replace the temporary `compile` script with `typecheck: bun check` and remove the old tsc watch remnants. Run `bun run typecheck` and fix every error that the newer Node/VS Code types or TypeScript 7 rules report, without changing runtime behavior.
    - Run `bun run vscode:prepublish` and `bun run verify:bundle` afterwards.
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_
- [x] 4. Checkpoint: type checks pass on Kiro's API and Node 24 types
  - Confirm `bun run typecheck` reports zero errors and the bundle still passes the verifier.
- [x] 5. Migrate to ESLint 10 with the TypeScript 6 compiler API
  - [x] 5.1 Install the new lint toolchain
    - Add `eslint@^10`, `typescript-eslint@^8` and `eslint-plugin-jsdoc@^65`. Change `typescript` to the alias `npm:@typescript/typescript6@^6.0.2`. Remove `@typescript-eslint/parser` and `@typescript-eslint/eslint-plugin`.
    - Confirm `bun pm ls` shows TypeScript 6 under `typescript` and no TypeScript 5 or removed packages. Run ESLint on a sample `src` file with the default flat config handling to catch peer dependency errors before writing the final config.
    - _Requirements: 6.4, 6.5, 6.6_
  - [x] 5.2 Write the flat config and remove the legacy config
    - Create `eslint.config.mjs` using the design's structure: `globalIgnores` for `out/`, `node_modules/` and `**/*.d.ts`, a `src/**/*.ts` block using `tseslint.parser` and the `typescript-eslint` and `jsdoc` plugins, and every non-formatting rule from `.eslintrc.json` at its original severity and options. Keep `no-buffer-constructor` even though it is deprecated.
    - Delete `.eslintrc.json` and `.eslintignore`. Update their entries in `.vscodeignore`.
    - _Requirements: 6.1, 6.2, 6.3, 6.6, 6.7_
  - [x] 5.3 Add the lint script and get it clean
    - Add `lint: eslint src`. Run it and fix warnings where the fix does not change behavior. Report any remaining warnings and confirm zero errors. Introduce a temporary syntax error, confirm the exit code is non-zero, then remove it.
    - _Requirements: 6.8, 6.9_
- [x] 6. Checkpoint: ESLint 10 runs on Node with zero errors
  - Confirm `bun run lint`, `bun run typecheck` and `bun run verify:bundle` pass together.
- [x] 7. Add bun fmt and format the repository
  - [x] 7.1 Configure the formatter
    - Create `.prettierrc.json` and `.prettierignore` exactly as in the design, including the `.kiro/`, API_Type_Files and `bun.lock` exclusions. Add `format: bun fmt` and `format:check: bun fmt --check`. Update `.vscodeignore` with the new config files, `.node-version` and `eslint.config.mjs`.
    - Run `bun fmt --doctor` to confirm Bun reads the config. Run `bun run format:check` and confirm it lists the currently unformatted files and exits 1 without changing them.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 7.2 Apply formatting in a dedicated commit
    - Run `bun run format`, then review `git diff --ignore-all-space` to confirm that only quote, semicolon, comma and line-break changes were made. Commit the formatting separately with a `style:` message, as the user asked. Confirm no `src/common/` file still uses tabs and that `bun run format:check` exits 0.
    - Run the type check, lint, production bundle and bundle verifier after formatting.
    - _Requirements: 7.3, 7.6_
- [x] 8. Package with @vscode/vsce
  - [x] 8.1 Switch the packager to the scoped package
    - Add `@vscode/vsce@^4` as a devDependency and change `package` to `vsce package --no-dependencies`. Complete the final `.vscodeignore` from the design.
    - _Requirements: 8.1, 8.2, 8.3, 8.4_
  - [x] 8.2 Verify VSIX contents and record the manual Kiro install check
    - Run `bunx vsce ls --no-dependencies` and confirm that only `package.json`, `out/extension.js`, `resources/icon.png`, `README.md`, `CHANGELOG.md` and `LICENSE.txt` are listed. Run `bun run package` and confirm that a `.vsix` is written to the repository root with no sourcemap.
    - Ask the user to install the VSIX in Kiro on Windows and confirm the "Remote-WSL" commands, the "WSL Targets" view and "Connect to WSL" opening a WSL window. Record the result.
    - _Requirements: 8.2, 8.3, 8.4, 8.5_
- [x] 9. Enforce checks in the release and pull request workflows
  - [x] 9.1 Rewrite the release setup and check steps
    - In `.github/workflows/release.yml`, change `actions/checkout@v4` to `actions/checkout@v7`, add `actions/setup-node@v7` with `node-version-file: .node-version`, and `oven-sh/setup-bun@v2` with `bun-version: 1.4.5` before install. Keep the existing `bun ci` and "Package extension" steps, and add `format:check`, `typecheck` and `lint` between install and package, and `verify:bundle` after package, in the design's order. Do not alter `::set-output`, "Ensure new version" or "Create GitHub release".
    - Parse the file with Bun's built-in YAML parser, and review that any failing step stops before the release step.
    - _Requirements: 9.1, 10.1, 10.2, 10.3, 10.4, 10.5_
  - [x] 9.2 Create the pull request workflow
    - Create `.github/workflows/ci.yml` exactly as in the design: `pull_request` on `branches: [main]`, top-level `permissions: contents: read`, a concurrency group keyed on the pull request number with `cancel-in-progress: true`, and one `validate` job that runs `actions/checkout@v7`, `actions/setup-node@v7` from `.node-version`, setup-bun 1.4.5, `bun ci`, `format:check`, `typecheck`, `lint`, `package` and `verify:bundle` in that order.
    - Confirm the job has no release, tag or artifact-upload step and needs no secrets. Parse the file with Bun's built-in YAML parser and check the trigger, permissions, concurrency and step order against the design. Run `bun run format:check` so the new YAML follows the Formatting_Rules.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7_
  - [x] 9.3 Run the shared check sequence from a clean install
    - Reinstall from the lockfile with `bun ci` and run the commands in workflow order: `bun run format:check`, `bun run typecheck`, `bun run lint`, `bun run package` and `bun run verify:bundle`. All must pass. Do not trigger either GitHub workflow.
    - Give the user the pull request check: open a pull request to `main`, confirm the CI check runs and passes, and push a second commit during a run to confirm the earlier run is cancelled.
    - _Requirements: 10.3, 10.4, 13.1, 13.3, 13.4, 13.5_
- [x] 10. Finish dependency health and steering documentation
  - [x] 10.1 Audit and update the final dependency set
    - Run `bun audit`. For any vulnerability whose fix is outside its parent's declared range, add an `overrides` entry in `package.json` that pins a patched version, reinstall and re-audit until it reports zero vulnerabilities.
    - Run `bun outdated`. Any package listed other than `@types/node` and the `typescript` alias must be updated with `bun add -d <pkg>@latest`, then rechecked with type check, lint and build. Confirm `package.json` has no `dependencies` field.
    - _Requirements: 11.1, 11.2, 11.3, 11.4_
  - [x] 10.2 Rewrite the steering doc for the new toolchain
    - Update `.kiro/steering/tech.md` with the final stack (Bun bundler, `bun check`, ESLint 10 flat config, `bun fmt`, `@vscode/vsce`), every script with a one-line purpose, the Kiro 1.145.0 and Node 24 targets, the Pinned_Node_Version, the reason `typescript` is the TypeScript 6 alias, and a CI section stating that `ci.yml` runs the checks on pull requests to `main` and `release.yml` runs the same checks before publishing on manual dispatch. Replace the lint-enforced style section with the `bun fmt` config and remove the tabs note. Write conclusions only, with no investigation or verification logs.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_
- [x] 11. Final checkpoint: complete verification
  - Run `bun ci`, `format:check`, `typecheck`, `lint`, `package` and `verify:bundle`, then `bun audit` and `bun outdated`. Confirm every acceptance criterion in requirements.md is covered, and that the manual F5, Kiro install and pull request checks were recorded.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.4"] },
    { "id": 3, "tasks": ["1.5"] },
    { "id": 4, "tasks": ["2"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["4"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2"] },
    { "id": 10, "tasks": ["5.3"] },
    { "id": 11, "tasks": ["6"] },
    { "id": 12, "tasks": ["7.1"] },
    { "id": 13, "tasks": ["7.2"] },
    { "id": 14, "tasks": ["8.1"] },
    { "id": 15, "tasks": ["8.2"] },
    { "id": 16, "tasks": ["9.1", "9.2"] },
    { "id": 17, "tasks": ["9.3"] },
    { "id": 18, "tasks": ["10.1"] },
    { "id": 19, "tasks": ["10.2"] },
    { "id": 20, "tasks": ["11"] }
  ]
}
```

## Notes

- Formatting is committed separately as `style:` so the whitespace-only change stays reviewable.
- The manual checks in tasks 1.5 and 8.2 require Windows and Kiro. They are deliberately left to the user rather than run against this Linux workspace.
- Both workflows are validated locally and by YAML parsing. Neither is triggered from this workspace; the first real pull request to `main` exercises `ci.yml`.
- Making the CI check required for merging is a GitHub branch-protection setting and is not part of these tasks.
- The formatter excludes `.kiro/`, so these spec documents are never reformatted.
- F5 dev loop (task 1.5, Req 3.2–3.4): passed on Windows/Kiro. The one-shot `build` runs before the Extension Development Host starts, a breakpoint in `activate` binds and is hit, and a second F5 while `watch` runs launches immediately.
- VSIX install in Kiro (task 8.2, Req 8.5): passed on Windows. The "Remote-WSL" commands and the "WSL Targets" view appear, and "Connect to WSL" opens a WSL window.
- Pull request check (task 9.3, Req 13.1, 13.4, 13.5): pending. The user will push the branch and open a pull request to `main` on DanielCaz/open-remote-wsl, then confirm that CI runs and passes and that a second push cancels the earlier run.
