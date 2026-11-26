import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './form-validation'
import App from './App.tsx'
import { AppearancePreferences } from './AppearancePreferences'
import { InstitutionalProvider } from './InstitutionalContext'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <InstitutionalProvider><App /></InstitutionalProvider>
    <AppearancePreferences />
  </StrictMode>,
)
