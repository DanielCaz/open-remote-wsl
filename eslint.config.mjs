// @ts-check
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';
import jsdoc from 'eslint-plugin-jsdoc';

export default defineConfig([
    globalIgnores(['out/', 'node_modules/', '**/*.d.ts']),
    {
        files: ['src/**/*.ts'],
        languageOptions: {
            parser: tseslint.parser,
            ecmaVersion: 2020,
            sourceType: 'module',
        },
        plugins: { '@typescript-eslint': tseslint.plugin, jsdoc },
        rules: {
            'constructor-super': 'warn',
            'curly': 'warn',
            'eqeqeq': 'warn',
            // Deprecated in ESLint 10 but still runs.
            'no-buffer-constructor': 'warn',
            'no-caller': 'warn',
            'no-case-declarations': 'warn',
            'no-debugger': 'warn',
            'no-duplicate-case': 'warn',
            'no-duplicate-imports': 'warn',
            'no-eval': 'warn',
            'no-async-promise-executor': 'warn',
            'no-new-wrappers': 'warn',
            'no-redeclare': 'off',
            'no-sparse-arrays': 'warn',
            'no-throw-literal': 'warn',
            'no-unsafe-finally': 'warn',
            'no-unused-labels': 'warn',
            // Non-complete list of globals that are easy to access unintentionally.
            'no-restricted-globals': [
                'warn',
                'name',
                'length',
                'event',
                'closed',
                'external',
                'status',
                'origin',
                'orientation',
                'context',
            ],
            'no-var': 'warn',
            'jsdoc/no-types': 'warn',
            '@typescript-eslint/naming-convention': [
                'warn',
                {
                    selector: 'class',
                    format: ['PascalCase'],
                },
            ],
        },
    },
]);
