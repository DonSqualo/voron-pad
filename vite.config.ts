import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  server: {
    port: 3000,
    host: '0.0.0.0',
    open: false,
    proxy: {
      '/moonraker/websocket': {
        target: 'ws://10.224.43.172:7125',
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/moonraker\/websocket/, '/websocket'),
      },
      '/moonraker': {
        target: 'http://10.224.43.172:7125',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/moonraker/, ''),
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
  },
});
