import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { ThemeProvider } from './app/theme'
import { MeProvider } from './app/auth/useMe'
import { ToastProvider } from './app/components/Toast'
import './app/theme.css'
import './app/evidence.css'
import './app/pack04.css'
import './app/tracemind.css'

const container = document.getElementById('root')
if (!container) throw new Error('Missing #root in index.html')

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <MeProvider>
        <ToastProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ToastProvider>
      </MeProvider>
    </ThemeProvider>
  </StrictMode>,
)
