import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  server: { host: false },
  build: {
    // 아이폰 Safari 15~16.3은 class static 블록(three.js가 씀)을 못 읽어 스크립트 전체가 멈춤 → 그 아래로 낮춰 변환.
    // (맨 위 await는 Safari 15부터 되니 그대로)
    target: ['es2022', 'safari15', 'chrome100', 'firefox100', 'edge100'],
    chunkSizeWarningLimit: 1500,
  },
})
