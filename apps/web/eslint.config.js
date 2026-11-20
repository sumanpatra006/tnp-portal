import { config } from '@tnp/config/eslint';

const forbid = ['@tnp/db', '@tnp/api', '@tnp/worker'];

export default [
  ...config({
    tsconfigRootDir: import.meta.dirname,
    env: 'browser',
    app: 'web',
    forbid,
  }),
  {
    // Playwright tests run in Node, not the browser, so Node built-ins are fine there.
    files: ['e2e/**', 'playwright.config.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: forbid.map((name) => ({ name, message: 'The web app must not import this.' })) },
      ],
    },
  },
];
