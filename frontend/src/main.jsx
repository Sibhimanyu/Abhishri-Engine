import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext'
import NativeUpdateBanner from './components/NativeUpdateBanner.jsx'
import DialogHost from './ui/DialogHost.jsx'

import AppUpdater from './components/AppUpdater.jsx'
import { BrowserRouter } from 'react-router-dom'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AppUpdater />
      <AuthProvider>
        <App />
        <NativeUpdateBanner />
        <DialogHost />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
