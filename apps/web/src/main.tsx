import { createRoot } from 'react-dom/client'
import App from './App.tsx'

// In the desktop app, use its alert/confirm (electron/preload.js): Electron's
// built-in ones leave text fields unable to take typing afterwards on Windows.
const desktop = (window as Window & {
  persfinDesktop?: { alert: (message?: unknown) => void; confirm: (message?: string) => boolean }
}).persfinDesktop
if (desktop) {
  window.alert = desktop.alert
  window.confirm = desktop.confirm
}

createRoot(document.getElementById('root')!).render(<App />)
