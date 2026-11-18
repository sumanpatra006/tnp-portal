import { config } from '@tnp/config/eslint';

export default config({
  tsconfigRootDir: import.meta.dirname,
  env: 'node',
  app: 'worker',
  forbid: ['@tnp/web', '@tnp/api'],
});
