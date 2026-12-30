import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import ubinDeret from './scripts/vite-ubin-deret.ts'

// base './' supaya hasil build bisa di-host di subfolder mana pun
// (GitHub Pages, Netlify, Vercel, atau dibuka lewat `vite preview`).
export default defineConfig({
  base: './',
  // ubinDeret: deret waktu per ubin kecil, supaya hanya blok titik yang dibaca yang diunduh
  plugins: [react(), tailwindcss(), ubinDeret()],
  server: { port: 5173 },
  // Worker MapLibre v6 adalah modul ES.
  worker: { format: 'es' },
  // Satu bundel utama, sengaja tidak dipecah per pustaka: pengunjung baru (mis. di pameran) membuka situs
  // sekali, dan pada sinyal lambat banyak file JS sekaligus memperlambat tampilan pertama (CSS ikut berebut).
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
