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
          new URL(
            process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1'
              ? './project-home-harness.tsx'
              : '../../src/test/LegacyProjectReadHarness.tsx',
            import.meta.url,
          ),
        ),
      },
    ],
  },
});
