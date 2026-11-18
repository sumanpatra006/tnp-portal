import { config } from '@tnp/config/eslint';

export default config({
  tsconfigRootDir: import.meta.dirname,
  env: 'node',
  forbid: ['@tnp/web', '@tnp/api', '@tnp/worker', '@tnp/ui'],
});
