import { config } from '@tnp/config/eslint';

export default config({
  tsconfigRootDir: import.meta.dirname,
  env: 'node',
  app: 'api',
  forbid: ['@tnp/web', '@tnp/worker'],
});
