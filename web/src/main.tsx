import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { Solo } from './routes/Solo.tsx'
import './style.css'

const Table = lazy(() => import('./table/Practice.tsx'))
const Kit = lazy(() => import('./motion/Kit.tsx'))
const Habits = lazy(() => import('./routes/Habits.tsx').then((m) => ({ default: m.Habits })))
const Together = lazy(() => import('./routes/Together.tsx').then((m) => ({ default: m.Together })))
const How = lazy(() => import('./routes/More.tsx').then((m) => ({ default: m.How })))
const LookB = lazy(() => import('./look-b/LookB.tsx').then((m) => ({ default: m.LookB })))
const NotFound = lazy(() => import('./routes/More.tsx').then((m) => ({ default: m.NotFound })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<div className="min-h-screen bg-pale-sky" />}>
        <Routes>
          <Route path="/look/kit" element={<Kit />} />
          <Route path="/" element={<Solo />} />
          <Route path="/table" element={<Table />} />
          <Route path="/habits" element={<Habits />} />
          <Route path="/together" element={<Together />} />
          <Route path="/how" element={<How />} />
          <Route path="/look/b" element={<LookB />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)
