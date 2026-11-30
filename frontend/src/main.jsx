import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext'
import NativeUpdateBanner from './components/NativeUpdateBanner.jsx'
import DialogHost from './ui/DialogHost.jsx'

import { installStaleChunkReload } from './utils/staleChunk'
import { BrowserRouter } from 'react-router-dom'

// A redeploy deletes old hashed chunks; reload once when Vite reports a failed lazy import.
installStaleChunkReload()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
        <NativeUpdateBanner />
        <DialogHost />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
