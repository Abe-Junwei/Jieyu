import { mergeConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import config from '../../vite.config';

// Retain domain integration coverage without exposing the retired UI in production.
export default mergeConfig(config, {
  resolve: {
    alias: [
      {
        find: /^\.\/pages\/DesktopHomePage$/,
        replacement: fileURLToPath(
          new URL('../../src/test/LegacyProjectReadHarness.tsx', import.meta.url),
        ),
      },
    ],
  },
});
