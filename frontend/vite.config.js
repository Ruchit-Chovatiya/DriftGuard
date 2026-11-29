import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages hosts the project under its repository name.
const repository = process.env.GITHUB_ACTIONS === 'true' ? process.env.GITHUB_REPOSITORY?.split('/').at(-1) : null

export default defineConfig({
  base: process.env.VITE_BASE_PATH || (repository ? `/${repository}/` : '/'),
  plugins: [react()],
})
