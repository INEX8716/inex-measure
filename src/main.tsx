import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'
import { toast } from './lib/toast.ts'

const updateApp = registerSW({
  onNeedRefresh() {
    toast('새 버전이 있습니다. 입력을 마친 뒤 업데이트해 주세요.', 'info', {
      label: '업데이트',
      run: () => void updateApp(true),
    })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
