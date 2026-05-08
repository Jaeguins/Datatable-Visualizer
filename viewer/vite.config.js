import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',   // file:// 프로토콜에서 직접 열기 위해 상대 경로 사용
})
