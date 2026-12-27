import { StrictMode, Suspense, lazy, useState, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'
import { Broken } from './ui/Broken.tsx'
import { pressOnce } from './ui/once.ts'
import './style.css'

/** A page in its own file. The page you open first is loaded before the first paint, so nothing waits behind an empty screen. */
function page(load: () => Promise<ComponentType>) {
  let ready: ComponentType | null = null
  const first = () => load().then((C) => { ready = C; return { default: C } })
  const Later = lazy(first)
  // Chosen once, when the page opens. Changing it later would start the page again and lose what is on it.
  function Page() {
    const [Now] = useState<ComponentType>(() => ready ?? Later)
    return <Now />
  }
  return { first, Page }
}

const PAGES = {
  '/': page(() => import('./routes/Solo.tsx').then((m) => m.Solo)),
  '/coach': page(() => import('./routes/Coach.tsx').then((m) => m.Coach)),
  '/play': page(() => import('./routes/Play.tsx').then((m) => m.Play)),
  '/screen': page(() => import('./routes/Screen.tsx').then((m) => m.Screen)),
  '/habits': page(() => import('./routes/Habits.tsx').then((m) => m.Habits)),
  '/table': page(() => import('./table/Practice.tsx').then((m) => m.default)),
  '/look/kit': page(() => import('./motion/Kit.tsx').then((m) => m.default)),
  '/look/b': page(() => import('./look-b/LookB.tsx').then((m) => m.LookB)),
  '/together': page(() => import('./routes/Together.tsx').then((m) => m.Together)),
  '/how': page(() => import('./routes/More.tsx').then((m) => m.How)),
  '*': page(() => import('./routes/More.tsx').then((m) => m.NotFound)),
}
const TONE: Record<string, string> = { '/': 'bg-sun', '/play': 'bg-sun', '/how': 'bg-paper' }
const blank = (path: string) => `min-h-screen ${TONE[path] ?? 'bg-pale-sky'}`

function Pages() {
  const { pathname } = useLocation()
  return (
    <Suspense fallback={<div className={blank(pathname)} />}>
      <Broken key={pathname}>
        <Routes>{Object.entries(PAGES).map(([path, { Page }]) => <Route key={path} path={path} element={<Page />} />)}</Routes>
      </Broken>
    </Suspense>
  )
}

pressOnce()
const root = document.getElementById('root')!
root.className = blank(location.pathname)
const here = PAGES[location.pathname as keyof typeof PAGES] ?? PAGES['*']
// When the file does not load, the page itself shows that and offers to try again.
void here.first().catch(() => undefined).then(() => {
  root.className = ''
  createRoot(root).render(<StrictMode><BrowserRouter><Pages /></BrowserRouter></StrictMode>)
})
