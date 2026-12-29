import js from '@eslint/js';
import babelParser from '@babel/eslint-parser';
import prettier from 'eslint-plugin-prettier/recommended';
import globals from 'globals';

export default [
    { ignores: ['coverage/', 'src/tests/'] },
    js.configs.recommended,
    prettier,
    {
        languageOptions: {
            parser: babelParser,
            globals: globals.node,
        },
        rules: {
            'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
        },
    },
];
