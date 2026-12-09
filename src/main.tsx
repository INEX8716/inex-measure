import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startAppInstall } from './lib/appInstall.ts'
import { startAppUpdates } from './lib/appUpdate.ts'

startAppInstall()
startAppUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
