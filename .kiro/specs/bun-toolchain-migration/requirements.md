# Requirements Document

## Introduction

The open-remote-wsl extension's devDependencies were locked in August 2023. `bun audit` reports 41 vulnerabilities, most of them in webpack's dependency tree, and the `package` and `update-dts` scripts call CLIs under deprecated package names (`vsce`, `vscode-dts`).

This feature replaces the build toolchain with a Bun-based one aimed at Kiro, the editor the extension is used with:

- `bun build` replaces webpack, ts-loader and webpack-cli as the bundler.
- `bun check` replaces `tsc` as the type checker and applies TypeScript 7's rules.
- `bun fmt` becomes the formatter, configured through `.prettierrc.json`.
- ESLint 10 with a flat config keeps correctness rules only. TypeScript 6 is installed under the `typescript` name only because typescript-eslint and eslint-plugin-jsdoc import the compiler API.
- `@vscode/vsce` and `@vscode/dts` replace the deprecated CLIs.
- The extension targets Kiro's base, VS Code 1.145.0, whose extension host runs Node 24.
- The release workflow enforces formatting, type checking, linting and a bundle smoke test before packaging.
- A new pull request workflow runs the same checks on every pull request that targets `main`.

The extension's runtime behavior does not change. Out of scope: replacing the deprecated `::set-output` syntax in `release.yml`, and raising the `tsconfig.json` `target` or `lib` beyond ES2020.

## Glossary

- **Extension**: The open-remote-wsl VS Code extension in this repository, with entry point `src/extension.ts`.
- **Kiro_Host**: The Kiro editor (version 1.7.25 at the time of writing), based on VS Code 1.145.0, whose extension host runs Node 24.
- **Build_System**: The `package.json` scripts, devDependencies and configuration files (`tsconfig.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.vscodeignore`, `.node-version`) that build, check and package the Extension.
- **Bundler**: The `bun build` command as invoked by the Build_System's `bundle` script.
- **Bundle**: The file `out/extension.js` produced by the Bundler.
- **Bundle_Verifier**: The script `scripts/verify-bundle.cjs`, run with Node, that loads the Bundle with a stubbed `vscode` module and checks its exports and requires.
- **Type_Checker**: The `bun check` command as invoked by the Build_System's `typecheck` script.
- **Linter**: ESLint 10 configured by `eslint.config.mjs`, as invoked by the Build_System's `lint` script.
- **Formatter**: The `bun fmt` command as invoked by the Build_System's `format` and `format:check` scripts.
- **Packager**: The `vsce` CLI from the `@vscode/vsce` package, as invoked by the Build_System's `package` script.
- **DTS_Fetcher**: The `dts` CLI from the `@vscode/dts` package, as invoked by the Build_System's `update-dts` script.
- **API_Type_Files**: The generated files `vscode.d.ts`, `vscode.proposed.resolvers.d.ts` and `vscode.proposed.contribViewsRemote.d.ts` in the repository root.
- **Dev_Loop**: The `.vscode/tasks.json` and `.vscode/launch.json` configuration used to run the Extension in an Extension Development Host with F5.
- **Release_Workflow**: The GitHub Actions workflow `.github/workflows/release.yml`.
- **CI_Workflow**: The GitHub Actions workflow `.github/workflows/ci.yml`, which validates pull requests that target the `main` branch.
- **VSIX**: The `.vsix` package file produced by the Packager.
- **Pinned_Node_Version**: The Node version `24.22.2`, recorded in `.node-version`.
- **Steering_Doc**: The file `.kiro/steering/tech.md`.
- **Formatting_Rules**: Single quotes, semicolons, 4-space indentation with spaces (no tabs) and a print width of 120 for source files, and 2-space indentation for `*.json`, `*.yml`, `*.yaml` and `*.md` files.

## Requirements

### Requirement 1: Bundle with Bun

**User Story:** As the extension maintainer, I want `bun build` to produce the extension bundle, so that webpack and its vulnerable dependency tree are no longer needed.

#### Acceptance Criteria

1. WHEN the `bundle` script runs, THE Bundler SHALL write the Bundle as a single CommonJS file targeting Node from the entry point `src/extension.ts`.
2. THE Bundler SHALL treat `vscode` as the only external module.
3. WHEN the `build` script runs, THE Bundler SHALL write a linked sourcemap file `out/extension.js.map` next to the Bundle.
4. WHEN the `vscode:prepublish` script runs, THE Build_System SHALL delete the `out/` directory before bundling.
5. WHEN the `vscode:prepublish` script runs, THE Bundler SHALL write a minified Bundle without a sourcemap.
6. THE Build_System SHALL contain none of the packages `webpack`, `webpack-cli`, `ts-loader` and `@types/webpack`.
7. THE Build_System SHALL contain no `webpack.config.js` file.

### Requirement 2: Verify the bundle loads

**User Story:** As the extension maintainer, I want an automated check that the bundle loads the way VS Code loads it, so that a broken bundle never ships, given that Bun's CommonJS output is labeled experimental.

#### Acceptance Criteria

1. WHEN the `verify:bundle` script runs, THE Bundle_Verifier SHALL load the Bundle with Node's `require()` while returning a stub object for the `vscode` module.
2. WHEN the Bundle_Verifier loads the Bundle, THE Bundle_Verifier SHALL assert that the Bundle exports `activate` and `deactivate` as functions.
3. WHEN the Bundle_Verifier inspects the Bundle, THE Bundle_Verifier SHALL assert that every module the Bundle requires is either `vscode` or a Node built-in module.
4. IF any assertion of the Bundle_Verifier fails, THEN THE Bundle_Verifier SHALL print the failed assertion and exit with a non-zero exit code.
5. IF the Bundle file does not exist, THEN THE Bundle_Verifier SHALL print the missing path and exit with a non-zero exit code.
6. WHEN all assertions of the Bundle_Verifier pass, THE Bundle_Verifier SHALL exit with exit code 0.

### Requirement 3: Development loop

**User Story:** As the extension maintainer, I want F5 to rebuild the bundle on change and launch the extension, so that local development keeps working without webpack or tsc emit.

#### Acceptance Criteria

1. WHEN the `watch` script runs, THE Bundler SHALL rebuild the Bundle with a linked sourcemap each time a file under `src/` changes.
2. WHEN the user starts the "Extension" launch configuration, THE Dev_Loop SHALL run the `watch` script as a background pre-launch task.
3. WHILE the `watch` script runs, THE Dev_Loop SHALL detect the start and end of each rebuild from the Bundler's output so that the launch waits for the first build to finish.
4. WHILE the Extension runs in the Extension Development Host, THE Dev_Loop SHALL map breakpoints in `src/**/*.ts` to the Bundle through the linked sourcemap.

### Requirement 4: Target Kiro

**User Story:** As the extension maintainer, I want the extension's declared engine and type definitions to match Kiro, so that the type checker catches APIs that Kiro does not provide.

#### Acceptance Criteria

1. THE Build_System SHALL declare `engines.vscode` as `^1.145.0`.
2. THE Build_System SHALL declare `@types/node` with a version range limited to major version 24.
3. WHEN the `update-dts` script runs, THE DTS_Fetcher SHALL download the API_Type_Files from the `1.145.0` tag of the microsoft/vscode repository.
4. WHEN dependencies are installed, THE Build_System SHALL run the `update-dts` script as the `postinstall` step.
5. THE Build_System SHALL invoke the DTS_Fetcher from the `@vscode/dts` package declared as a devDependency, and SHALL NOT invoke the deprecated `vscode-dts` package.

### Requirement 5: Type check with bun check

**User Story:** As the extension maintainer, I want `bun check` to type check the extension under TypeScript 7's rules, so that type checking is fast and ready for TypeScript 7.

#### Acceptance Criteria

1. WHEN the `typecheck` script runs, THE Type_Checker SHALL type check every file under `src/` together with the API_Type_Files, using `tsconfig.json`.
2. IF the Type_Checker finds a type error, THEN THE Type_Checker SHALL print the error location and exit with a non-zero exit code.
3. THE Build_System SHALL configure `tsconfig.json` to emit no JavaScript files.
4. THE Build_System SHALL configure `tsconfig.json` with `types` set to `["node"]`, `isolatedModules` enabled, and module settings that TypeScript 7 accepts for bundled code.
5. THE Build_System SHALL keep the existing strictness options of `tsconfig.json` (`strict`, `noImplicitAny`, `noImplicitReturns`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters`, `forceConsistentCasingInFileNames`).
6. WHEN the `typecheck` script runs on the migrated source, THE Type_Checker SHALL report zero errors.
7. THE Build_System SHALL contain no script that runs `tsc` to emit JavaScript.

### Requirement 6: Lint with ESLint 10

**User Story:** As the extension maintainer, I want current ESLint with a flat config that checks correctness only, so that linting stays supported and never conflicts with the formatter.

#### Acceptance Criteria

1. WHEN the `lint` script runs, THE Linter SHALL lint every `*.ts` file under `src/` using the configuration in `eslint.config.mjs`.
2. THE Linter SHALL ignore `out/`, `node_modules/` and all `*.d.ts` files.
3. THE Linter SHALL apply every rule from the former `.eslintrc.json` that exists in ESLint 10, typescript-eslint 8 or eslint-plugin-jsdoc 65, at the severity it had in `.eslintrc.json`, except the formatting rules `semi`, `quotes`, `no-extra-semi`, `@typescript-eslint/semi`, `@typescript-eslint/quotes` and `@typescript-eslint/member-delimiter-style`.
4. THE Build_System SHALL declare `eslint` with major version 10, `typescript-eslint` with major version 8 and `eslint-plugin-jsdoc` with major version 65 as devDependencies.
5. THE Build_System SHALL declare the `typescript` devDependency as the alias `npm:@typescript/typescript6@^6.0.2`.
6. THE Build_System SHALL contain none of the packages `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin` and `@stylistic/eslint-plugin`.
7. THE Build_System SHALL contain no `.eslintrc.json` or `.eslintignore` file.
8. WHEN the `lint` script runs on the migrated source, THE Linter SHALL report zero errors.
9. IF the Linter finds a rule violation of severity error, THEN THE Linter SHALL exit with a non-zero exit code.

### Requirement 7: Format with bun fmt

**User Story:** As the extension maintainer, I want one enforced code style applied by `bun fmt`, so that formatting is consistent and the editor's Prettier extension formats the same way.

#### Acceptance Criteria

1. THE Build_System SHALL define the Formatting_Rules in `.prettierrc.json`.
2. THE Build_System SHALL exclude `out/`, `node_modules/`, `.kiro/`, the API_Type_Files and `bun.lock` from formatting in `.prettierignore`.
3. WHEN the `format` script runs, THE Formatter SHALL rewrite every included file to follow the Formatting_Rules.
4. WHEN the `format:check` script runs, THE Formatter SHALL list every included file that does not follow the Formatting_Rules without modifying any file.
5. IF the `format:check` script finds a file that does not follow the Formatting_Rules, THEN THE Formatter SHALL exit with a non-zero exit code.
6. WHEN the `format:check` script runs on the migrated repository, THE Formatter SHALL report zero files that need formatting.

### Requirement 8: Package with @vscode/vsce

**User Story:** As the extension maintainer, I want to package the extension with the maintained `@vscode/vsce` CLI, so that the VSIX contains only what the extension needs at runtime.

#### Acceptance Criteria

1. THE Build_System SHALL invoke the Packager from the `@vscode/vsce` package, with major version 4, declared as a devDependency, and SHALL NOT invoke the deprecated `vsce` package.
2. WHEN the `package` script runs, THE Packager SHALL run the `vscode:prepublish` script and write a VSIX to the repository root.
3. THE Packager SHALL package the Extension without node_modules dependencies.
4. THE Build_System SHALL configure `.vscodeignore` so that the VSIX contains `package.json`, `out/extension.js`, the files under `resources/`, `README.md`, `CHANGELOG.md` and `LICENSE.txt`, and no other files apart from the manifest files that the Packager generates.
5. WHEN the VSIX is installed in the Kiro_Host on Windows, THE Extension SHALL register its "Remote-WSL" commands and the "WSL Targets" view.

### Requirement 9: Node version

**User Story:** As the extension maintainer, I want the tools that run on Node to use the same Node version locally and in CI, so that results do not depend on whichever Node a runner provides.

#### Acceptance Criteria

1. THE Build_System SHALL record the Pinned_Node_Version in a `.node-version` file at the repository root.
2. THE Build_System SHALL run the Linter, the Packager and the Bundle_Verifier with Node, not with the Bun runtime.
3. THE Build_System SHALL contain no `@types/bun` package.

### Requirement 10: Enforce checks in the release workflow

**User Story:** As the extension maintainer, I want the release workflow to fail before packaging when any check fails, so that only formatted, type-correct, lint-clean and loadable builds are released.

#### Acceptance Criteria

1. WHEN the Release_Workflow runs, THE Release_Workflow SHALL install the Pinned_Node_Version from `.node-version` before running any Build_System script.
2. WHEN the Release_Workflow runs, THE Release_Workflow SHALL install a pinned Bun version of at least 1.4.5.
3. WHEN the Release_Workflow runs, THE Release_Workflow SHALL run, in order, `bun ci`, the `format:check` script, the `typecheck` script, the `lint` script, the `package` script and the `verify:bundle` script.
4. IF any of the `format:check`, `typecheck`, `lint`, `package` or `verify:bundle` steps fails, THEN THE Release_Workflow SHALL stop without creating a GitHub release.
5. WHEN all check and packaging steps pass, THE Release_Workflow SHALL continue to run the existing version check and GitHub release steps unchanged.

### Requirement 11: Dependency health

**User Story:** As the extension maintainer, I want the final dependency set to be free of known vulnerabilities and current, so that the repository does not fall behind again unnoticed.

#### Acceptance Criteria

1. WHEN `bun audit` runs against the final lockfile, THE Build_System SHALL report zero vulnerabilities.
2. IF a transitive dependency has a known vulnerability whose fix lies outside the version range its parent declares, THEN THE Build_System SHALL declare an `overrides` entry in `package.json` that resolves a patched version.
3. WHEN `bun outdated` runs against the final lockfile, THE Build_System SHALL list no package other than `@types/node` and the `typescript` alias, which are pinned deliberately to Node 24 and TypeScript 6.
4. THE Build_System SHALL declare no runtime `dependencies`.

### Requirement 12: Steering documentation

**User Story:** As the extension maintainer, I want the project's steering document to describe the new toolchain, so that future agent sessions follow the current stack.

#### Acceptance Criteria

1. WHEN the migration is complete, THE Steering_Doc SHALL list the bundler, type checker, linter, formatter and packager of the Build_System.
2. WHEN the migration is complete, THE Steering_Doc SHALL list the Build_System scripts with a one-line purpose each.
3. WHEN the migration is complete, THE Steering_Doc SHALL state the Kiro_Host target (VS Code 1.145.0, Node 24) and the Pinned_Node_Version.
4. WHEN the migration is complete, THE Steering_Doc SHALL state that the `typescript` devDependency is TypeScript 6 installed only to provide the compiler API to the Linter.
5. THE Steering_Doc SHALL contain conclusions only, without investigation notes or verification logs.
6. WHEN the migration is complete, THE Steering_Doc SHALL describe when the CI_Workflow and the Release_Workflow run and which checks each one runs.

### Requirement 13: Validate pull requests to main

**User Story:** As the extension maintainer, I want every pull request to `main` to run the same checks as a release, so that problems are caught before merge instead of at release time.

#### Acceptance Criteria

1. WHEN a pull request that targets the `main` branch is opened, reopened or updated with new commits, THE CI_Workflow SHALL run.
2. WHEN the CI_Workflow runs, THE CI_Workflow SHALL install the Pinned_Node_Version from `.node-version` and the same pinned Bun version as the Release_Workflow before running any Build_System script.
3. WHEN the CI_Workflow runs, THE CI_Workflow SHALL run, in order, `bun ci`, the `format:check` script, the `typecheck` script, the `lint` script, the `package` script and the `verify:bundle` script.
4. IF any step of the CI_Workflow fails, THEN THE CI_Workflow SHALL stop and report a failed check on the pull request.
5. WHEN new commits are pushed to a pull request while a CI_Workflow run for that pull request is in progress, THE CI_Workflow SHALL cancel the in-progress run.
6. THE CI_Workflow SHALL grant its `GITHUB_TOKEN` read access to repository contents and no other permission.
7. THE CI_Workflow SHALL NOT create GitHub releases, tags or published artifacts.
