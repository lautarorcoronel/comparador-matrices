import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Project Pages se sirve en https://<user>.github.io/comparador-matrices/
  base: '/comparador-matrices/',
})
