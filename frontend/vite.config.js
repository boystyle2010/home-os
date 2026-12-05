import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icons/homeos-aurora.svg',
        'icons/homeos-grid-aurora.svg',
        'icons/homeos-obsidian.svg',
        'icons/homeos-sunset.svg',
        'icons/homeos-frost.svg',
        'icons/apple-touch-icon.png',
        'icons/homeos-aurora-192.png',
        'icons/homeos-aurora-512.png',
      ],
      workbox: {
        importScripts: ['/sw-bypass.js', '/sw-push.js'],
        navigateFallbackDenylist: [/^\/api\//, /^\/proxy\//, /^\/__homeos__\//],
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: 'Home OS',
        short_name: 'Home OS',
        description: 'A home screen for your self-hosted Docker apps',
        theme_color: '#0a0f1c',
        background_color: '#0a0f1c',
        display: 'standalone',
        viewport_fit: 'cover',
        icons: [
          { src: '/icons/homeos-aurora-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/homeos-aurora-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/homeos-aurora.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  build: {
    outDir: '../web/dist',
    emptyOutDir: true,
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8085',
      '/proxy': 'http://localhost:8085',
    },
  },
});
