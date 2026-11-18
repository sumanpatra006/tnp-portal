import { config } from '@tnp/config/eslint';

export default config({
  tsconfigRootDir: import.meta.dirname,
  env: 'universal',
  forbid: ['@tnp/db', '@tnp/web', '@tnp/api', '@tnp/worker', '@tnp/ui'],
});
