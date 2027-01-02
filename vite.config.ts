import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: '/mecha-sanguo-ep1/',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon-180.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: '機甲三國傳：討董篇',
        short_name: '機甲三國傳',
        lang: 'zh-Hant',
        description: '三國演義 × 機甲輔料 單機離線 2D 動作過關手機遊戲（第一集：討董篇）',
        start_url: '/mecha-sanguo-ep1/',
        scope: '/mecha-sanguo-ep1/',
        theme_color: '#141824',
        background_color: '#141824',
        display: 'standalone',
        orientation: 'any',
        icons: [
          {
            src: 'icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,ico}', 'sprites/*.png', 'cutscenes/*.jpg'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
