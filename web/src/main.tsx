import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>I Said Duck</h1>
      <p>A coach finds out what her players would really do with her words.</p>
    </main>
  </StrictMode>,
)
