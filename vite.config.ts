import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version.replace(/\.0$/, '')),
    __BUILD_TIME__: JSON.stringify(new Date().toLocaleString('sv', { timeZone: 'Asia/Seoul' }).slice(0, 16)),
  },
  devtools: {
    apply: 'serve',
  },
  build: {
    // exceljs는 엑셀을 받을 때만 불러오는 별도 청크(약 930kB)라 경고 대상에서 제외
    chunkSizeWarningLimit: 1000,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 실측 입력 도중 자동 새로고침되지 않도록, 새 버전은 사용자가 눌러서 적용한다
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: 'INEX 현장실측',
        short_name: '현장실측',
        description: '인익스 방충망 현장 실측·접수',
        lang: 'ko',
        start_url: '/',
        display: 'standalone',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        icons: [
          { src: '/icon-192-v2.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512-v2.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fonts', expiration: { maxEntries: 200 } },
          },
        ],
      },
    }),
  ],
})
