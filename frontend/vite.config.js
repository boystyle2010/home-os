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
        'icons/homeos-obsidian.svg',
        'icons/homeos-sunset.svg',
        'icons/homeos-frost.svg',
      ],
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/proxy\//],
      },
      manifest: {
        name: 'Home OS',
        short_name: 'Home OS',
        description: 'Modern Liquid Glass Docker Home OS',
        theme_color: '#070b14',
        background_color: '#070b14',
        display: 'standalone',
        viewport_fit: 'cover',
        icons: [
          {
            src: '/icons/homeos-aurora.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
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

        name: 'Home OS',
        short_name: 'Home OS',
        description: 'Modern Liquid Glass Docker Home OS',
        theme_color: '#0b0e17',
        background_color: '#0b0e17',
        display: 'standalone',
        viewport_fit: 'cover',
        icons: [
          {
            src: '/icons/homeos-aurora.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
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
