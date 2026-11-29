import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { PwaProvider } from './pwa/PwaProvider'
import './style.css'
import './ice-cream.css'
import './parlour.css'

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><PwaProvider><App /></PwaProvider></React.StrictMode>)