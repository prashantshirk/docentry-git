import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

const savedTheme = localStorage.getItem('theme')
const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
const isDark = savedTheme === 'dark' || (savedTheme !== 'light' && prefersDark)
document.documentElement.classList.toggle('dark', isDark)

window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  const current = localStorage.getItem('theme')
  if (current !== 'dark' && current !== 'light') {
    document.documentElement.classList.toggle('dark', e.matches)
    window.dispatchEvent(new Event('theme-updated'))
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
