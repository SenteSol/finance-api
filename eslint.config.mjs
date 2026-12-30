import js from '@eslint/js';
import prettier from 'eslint-plugin-prettier/recommended';
import globals from 'globals';

export default [
    { ignores: ['coverage/', 'src/test/', 'src/**/*.spec.js'] },
    js.configs.recommended,
    prettier,
    {
        languageOptions: {
            globals: globals.node,
        },
        rules: {
            'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        },
    },
    { files: ['e2e/**'], languageOptions: { globals: globals.mocha } },
];
