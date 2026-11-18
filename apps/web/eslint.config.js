import { config } from '@tnp/config/eslint';

export default config({
  tsconfigRootDir: import.meta.dirname,
  env: 'browser',
  app: 'web',
  forbid: ['@tnp/db', '@tnp/api', '@tnp/worker'],
});
