import { defineConfig, loadEnv } from 'vite';

// Forward development API requests to the local Express server.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    server: {
      proxy: {
        '/api': {
          target: env.VITE_BACKEND_TARGET || 'http://127.0.0.1:3000',
        },
      },
    },
  };
});
