import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const lanHost = process.env.CSE_PREVIEW_LAN_HOST;
const lanOrigin = lanHost ? `http://${lanHost}:5173` : undefined;

export default defineConfig({
  cacheDir: lanHost ? 'node_modules/.vite-lan' : undefined,
  plugins: [tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom', '@tanstack/react-query'],
          charts: ['recharts'],
        },
      },
    },
  },
  server: {
    host: lanHost || '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        configure(proxy) {
          if (!lanOrigin) return;
          proxy.on('proxyReq', (outgoing, incoming) => {
            // Forward only an exact same-origin request from the opted-in LAN preview.
            if (incoming.headers.origin === lanOrigin && incoming.headers.host === `${lanHost}:5173`) {
              outgoing.setHeader('Origin', 'http://127.0.0.1:5173');
            }
          });
        },
      },
    },
  },
});
