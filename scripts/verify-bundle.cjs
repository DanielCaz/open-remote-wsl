#!/usr/bin/env node
// @ts-check
'use strict';

/*
 * Smoke test for the extension bundle.
 *
 * usage: node scripts/verify-bundle.cjs [bundlePath]
 *        bundlePath defaults to <repo>/out/extension.js
 * exit 0: all checks passed, prints "verify-bundle: OK (<bundlePath>) requires: <sorted list>"
 * exit 1: a check failed, prints "verify-bundle: FAIL - <reason>" to stderr
 *
 * The bundle is loaded with Node's require(), the same way VS Code loads `main`, while `vscode`
 * resolves to a stub. `activate` is never called.
 */

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const DEFAULT_BUNDLE_PATH = path.resolve(__dirname, '..', 'out', 'extension.js');

/**
 * Returns every string-literal specifier passed to require() in the source, in order of appearance.
 * @param {string} source
 * @returns {string[]}
 */
function collectStaticRequires(source) {
    const specifiers = [];
    const pattern = /\brequire\(\s*(['"`])([^'"`]+)\1\s*\)/g;
    let match;
    while ((match = pattern.exec(source)) !== null) {
        specifiers.push(match[2]);
    }
    return specifiers;
}

/**
 * True when the specifier is 'vscode' or a Node built-in module (with or without the `node:` prefix).
 * @param {string} specifier
 * @returns {boolean}
 */
function isAllowedRequire(specifier) {
    return specifier === 'vscode' || Module.isBuiltin(specifier);
}

/**
 * Creates a recursive stub for the `vscode` module. Every property read returns another stub (the same
 * one for repeated reads of a key), and calling or constructing a stub returns a stub. The stub's
 * prototype is a proxy that also yields stubs, so interop helpers that copy a module into a new object
 * with the same prototype (such as Bun's `__toESM`) still resolve any member.
 * @returns {any}
 */
function createVscodeStub() {
    /**
     * @returns {any}
     */
    function makeStub() {
        /** @type {Map<string | symbol, any>} */
        const children = new Map();
        /** @type {any} */
        let proto;

        /**
         * @param {string | symbol} key
         * @returns {any}
         */
        const child = (key) => {
            if (key === 'then') {
                // Not a thenable, so awaiting a stub does not hang.
                return undefined;
            }
            if (key === Symbol.toPrimitive) {
                return () => '';
            }
            let value = children.get(key);
            if (value === undefined) {
                value = makeStub();
                children.set(key, value);
            }
            return value;
        };

        // A regular function is both callable and constructible. Its own `prototype` is writable, so
        // returning a stub for it does not break the Proxy invariants.
        const target = function () {};
        /** @type {any} */
        const stub = new Proxy(target, {
            get: (_target, key) => child(key),
            apply: () => makeStub(),
            construct: () => makeStub(),
            getPrototypeOf: () => {
                if (proto === undefined) {
                    proto = new Proxy(Object.create(null), { get: (_t, key) => child(key) });
                }
                return proto;
            },
        });
        return stub;
    }

    return makeStub();
}

/**
 * Installs a Module._load hook that returns the vscode stub and records each request whose parent module
 * is the bundle, requires the bundle, then restores the original Module._load. Errors thrown while
 * loading the bundle propagate to the caller.
 * @param {string} bundlePath absolute path of the bundle
 * @returns {{ exports: any, requests: string[] }}
 */
function loadBundle(bundlePath) {
    /** @type {string[]} */
    const requests = [];
    const vscodeStub = createVscodeStub();
    const moduleInternals = /** @type {any} */ (Module);
    const originalLoad = moduleInternals._load;

    moduleInternals._load = function (/** @type {string} */ request, /** @type {any} */ parent) {
        if (parent && parent.filename === bundlePath) {
            requests.push(request);
        }
        if (request === 'vscode') {
            return vscodeStub;
        }
        return originalLoad.apply(this, arguments);
    };

    delete require.cache[bundlePath];
    try {
        const exports = require(bundlePath);
        return { exports, requests };
    } finally {
        moduleInternals._load = originalLoad;
        delete require.cache[bundlePath];
    }
}

/**
 * Prints the failure reason to stderr and exits with code 1.
 * @param {string} reason
 * @returns {never}
 */
function fail(reason) {
    process.stderr.write(`verify-bundle: FAIL - ${reason}\n`);
    process.exit(1);
}

/**
 * Runs all checks against the bundle and exits the process with the result.
 * @param {string[]} [argv] command-line arguments after the script name
 * @returns {never}
 */
function main(argv = process.argv.slice(2)) {
    const bundlePath = argv[0] ? path.resolve(argv[0]) : DEFAULT_BUNDLE_PATH;

    if (!fs.existsSync(bundlePath) || !fs.statSync(bundlePath).isFile()) {
        fail(`bundle not found: ${bundlePath}`);
    }

    const staticRequires = collectStaticRequires(fs.readFileSync(bundlePath, 'utf8'));

    /** @type {{ exports: any, requests: string[] }} */
    let loaded;
    try {
        loaded = loadBundle(bundlePath);
    } catch (err) {
        fail(`bundle threw while loading: ${err instanceof Error ? err.message : String(err)}`);
    }

    for (const name of ['activate', 'deactivate']) {
        if (!loaded.exports || typeof loaded.exports[name] !== 'function') {
            fail(`missing export: ${name}`);
        }
    }

    const requires = [...new Set([...staticRequires, ...loaded.requests])].sort();
    for (const specifier of requires) {
        if (!isAllowedRequire(specifier)) {
            fail(`disallowed require: ${specifier}`);
        }
    }

    process.stdout.write(`verify-bundle: OK (${bundlePath}) requires: ${requires.join(', ')}\n`);
    process.exit(0);
}

module.exports = { collectStaticRequires, isAllowedRequire, createVscodeStub, loadBundle, main };

if (require.main === module) {
    main();
}
