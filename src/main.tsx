import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { followSystemBars } from './lib/systemBars'
import { followTextSize } from './lib/textSize'
import { followInputModality } from './lib/quietFocus'
import { keepStrayDropsOut } from './lib/strayDrops'

// Before the first render, so the first frame already clears Android's bars (#198).
followSystemBars(window)
// Before the first render too, so the first frame is drawn at the phone's text size.
followTextSize(window)
// Before anything can give the focus back, so it knows whether a ring is owed.
followInputModality(window)
// Before a file can be dragged in: one let go outside the import zone must not open in
// place of the app.
keepStrayDropsOut(window)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
