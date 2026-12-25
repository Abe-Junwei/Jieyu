import { mergeConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import config from '../../vite.config.ts';
import { dashboardEnabled } from './desktop-flags.ts';

// Retain domain integration coverage without exposing the retired UI in production.
export default mergeConfig(config, {
  resolve: {
    alias: [
      {
        find: /^\.\/pages\/DesktopHomePage$/,
        replacement: fileURLToPath(
          new URL(
            dashboardEnabled
              ? './project-home-harness.tsx'
              : '../../src/test/LegacyProjectReadHarness.tsx',
            import.meta.url,
          ),
        ),
      },
    ],
  },
});
