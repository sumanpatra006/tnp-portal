import js from '@eslint/js';
import importPlugin from 'eslint-plugin-import';
import { builtinModules } from 'node:module';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const APPS = ['web', 'api', 'worker'];
const nodeBuiltins = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

/**
 * Shared flat config for every TypeScript workspace.
 * @param {object} opts
 * @param {string} opts.tsconfigRootDir  pass `import.meta.dirname`
 * @param {'node' | 'browser' | 'universal'} opts.env  runtime the code targets
 * @param {string} [opts.app]  this workspace's app name (apps/<app>); other apps become off-limits
 * @param {string[]} [opts.forbid]  workspace packages this code must never import
 */
export function config({ tsconfigRootDir, env, app, forbid = [] }) {
  const restrictedPaths = forbid.map((name) => ({
    name,
    message: `${name} is off-limits here (see the monorepo rules).`,
  }));
  if (env === 'universal' || env === 'browser') {
    restrictedPaths.push(
      ...nodeBuiltins.map((name) => ({
        name,
        message: 'This package must run in the browser too; no Node built-ins.',
      })),
    );
  }

  return tseslint.config(
    {
      ignores: [
        'dist/**',
        '.next/**',
        'coverage/**',
        'node_modules/**',
        '**/*.config.{js,mjs,cjs}',
        'next-env.d.ts',
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
        globals: env === 'node' ? globals.node : env === 'browser' ? globals.browser : {},
      },
      plugins: { import: importPlugin },
      settings: { 'import/resolver': { typescript: { project: tsconfigRootDir }, node: true } },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        'no-restricted-imports': ['error', { paths: restrictedPaths }],
        // Relative imports may never reach into another app.
        'import/no-restricted-paths': [
          'error',
          {
            zones: app
              ? APPS.filter((other) => other !== app).map((other) => ({
                  target: './',
                  from: `../${other}`,
                  message: 'Apps never import from other apps; share code through packages/*.',
                }))
              : APPS.map((other) => ({
                  target: './',
                  from: `../../apps/${other}`,
                  message: 'Packages never import from apps.',
                })),
          },
        ],
      },
    },
  );
}
