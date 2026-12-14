import { defineConfig } from 'vite'

export default defineConfig({
  base: '/',
  server: { host: false },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
})
