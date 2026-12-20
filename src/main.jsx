import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
// Font del redesign, incluso nel bundle (solo lo stile normale: il browser scarica solo il sottoinsieme latino)
import '@fontsource-variable/plus-jakarta-sans/wght.css'
import './index.css'
import { avviaRegistroErrori } from './utils/registroErrori'

avviaRegistroErrori()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
