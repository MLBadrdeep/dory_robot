import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/** Dev server settings come from .env (no values in code). */
export default defineConfig(({ command, mode }) => {
  if (command !== 'serve') {
    return {
      plugins: [react()],
    };
  }

  const env = loadEnv(mode, process.cwd(), '');
  const required = ['WEB_DEV_HOST', 'WEB_DEV_PORT', 'SERVER_HOST', 'SERVER_PORT'] as const;
  const missing = required.filter((key) => !env[key]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing in .env: ${missing.join(', ')}. Copy .env.example to .env.`);
  }

  return {
    plugins: [react()],
    server: {
      host: env.WEB_DEV_HOST,
      port: Number(env.WEB_DEV_PORT),
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://${env.SERVER_HOST}:${env.SERVER_PORT}`,
          changeOrigin: true,
        },
      },
    },
  };
});
