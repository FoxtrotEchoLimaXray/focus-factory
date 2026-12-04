import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'coverage'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Build-time code runs in Node, not the browser.
    files: ['scripts/**', 'build/**', 'vite.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Architecture rule 1: the simulation must never import the renderer.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['pixi.js', 'pixi.js/*'], message: 'sim/ must stay renderer-free.' },
            { group: ['**/render/**'], message: 'sim/ must not depend on render/.' },
          ],
        },
      ],
    },
  },
  prettier,
);
