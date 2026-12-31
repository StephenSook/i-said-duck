import { StrictMode, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useLocation, useNavigationType } from 'react-router'
import { Broken } from './ui/Broken.tsx'
import { fitWords } from './ui/fit.ts'
import { later as page } from './ui/later.tsx'
import { pressOnce } from './ui/once.ts'
import './style.css'

const PAGES = {
  '/': page(() => import('./routes/Solo.tsx').then((m) => m.Solo)),
  '/coach': page(() => import('./routes/Coach.tsx').then((m) => m.Coach)),
  '/play': page(() => import('./routes/Play.tsx').then((m) => m.Play)),
  '/saved': page(() => import('./routes/Saved.tsx').then((m) => m.Saved)),
  '/screen': page(() => import('./routes/Screen.tsx').then((m) => m.Screen)),
  '/habits': page(() => import('./routes/Habits.tsx').then((m) => m.Habits)),
  '/table': page(() => import('./table/Practice.tsx').then((m) => m.default)),
  '/look/kit': page(() => import('./motion/Kit.tsx').then((m) => m.default)),
  '/together': page(() => import('./routes/Together.tsx').then((m) => m.Together)),
  '/story': page(() => import('./story/Story.tsx').then((m) => m.default)),
  '/how': page(() => import('./routes/More.tsx').then((m) => m.How)),
  '/peek': page(() => import('./routes/Peek.tsx').then((m) => m.Peek)),
  '/cheat': page(() => import('./routes/Cheat.tsx').then((m) => m.Cheat)),
  '/judges': page(() => import('./judges/Judges.tsx').then((m) => m.Judges)),
  '/privacy': page(() => import('./routes/Privacy.tsx').then((m) => m.Privacy)),
  '*': page(() => import('./routes/More.tsx').then((m) => m.NotFound)),
}
// The page you open first is loaded before the first paint, so nothing waits behind an empty screen.
const TONE: Record<string, string> = { '/': 'bg-sun', '/play': 'bg-sun', '/saved': 'bg-sun', '/story': 'bg-sun', '/how': 'bg-paper', '/peek': 'bg-paper', '/cheat': 'bg-paper', '/privacy': 'bg-paper' }
const blank = (path: string) => `min-h-screen ${TONE[path] ?? 'bg-pale-sky'}`

// Restore only after the lazy route has mounted. The old screen may be much shorter.
const positions = new Map<string, number>()
function RouteScroll() {
  const { key, hash, pathname } = useLocation()
  const at = useRef('')
  const action = useNavigationType()
  useLayoutEffect(() => {
    // A new filter on the same page keeps the reader's place. Only another page starts at its top.
    const moved = at.current !== pathname
    at.current = pathname
    const top = action === 'POP' ? positions.get(key) : moved ? 0 : undefined
    const back = () => { if (top !== undefined && !hash) scrollTo({ top, behavior: 'instant' }) }
    back()
    // A page that still loads its counts is too short for the old place. Try again as it grows, until the reader moves.
    let trying = !!top && !hash && scrollY < Math.floor(top)
    const remember = () => { if (!trying) positions.set(key, scrollY) }
    const grown = new ResizeObserver(() => { if (!trying) return; back(); if (scrollY >= Math.floor(top!)) stop() })
    const moves = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
    const stop = () => { trying = false; grown.disconnect(); clearTimeout(late); for (const m of moves) removeEventListener(m, stop); remember() }
    const late = setTimeout(stop, 8000)
    if (trying) { grown.observe(document.body); for (const m of moves) addEventListener(m, stop, { passive: true }) } else stop()
    addEventListener('scroll', remember, { passive: true })
    return () => { if (trying) positions.set(key, top!); trying = false; grown.disconnect(); clearTimeout(late); for (const m of moves) removeEventListener(m, stop); removeEventListener('scroll', remember) }
  }, [key, action, hash, pathname])
  return null
}

const { Page: RoundQuestion, first: loadQuestion } = page(() => import('./ui/Bar.tsx').then(m => m.RoundQuestion))

// Another tab can change visits before this page first loads the room code.
window.addEventListener('storage', event => {
  if (event.key === 'duck-switch' && event.newValue) window.duckNow = Promise.resolve({})
})

function Pages() {
  const { pathname } = useLocation()
  useEffect(() => {
    // A tab can leave a room before its keys expire.
    for (const store of ['localStorage', 'sessionStorage'] as const) {
      try {
        if (Object.keys(window[store]).some(k => /^duck-(live-|(?:key|code|coach|joined)-[\w-]{22})/.test(k))) {
          void import('./local/liveTicket.ts').catch(() => {})
          break
        }
      } catch { /* Storage is off. */ }
    }
    if (import.meta.env.PROD && 'serviceWorker' in navigator && navigator.onLine)
      (window.requestIdleCallback ?? setTimeout)(() => {
        void navigator.serviceWorker.register('/offline.js', { updateViaCache: 'none' }).catch(() => {})
      })
  }, [])
  return (
    <Suspense fallback={<div className={blank(pathname)} />}>
      <RouteScroll />
      {/* It waits on its own. The page must not stay empty until this file is here. */}
      <Suspense><RoundQuestion key={pathname} /></Suspense>
      <Broken key={pathname}>
        <Routes>{Object.entries(PAGES).map(([path, { Page }]) => <Route key={path} path={path} element={<Page />} />)}</Routes>
      </Broken>
    </Suspense>
  )
}

pressOnce()
fitWords()
const root = document.getElementById('root')!
root.className = blank(location.pathname)
const here = PAGES[location.pathname as keyof typeof PAGES] ?? PAGES['*']
// When the file does not load, the page itself shows that and offers to try again.
// The question listens from the first press. Its code is in a file the page needs anyway. A stalled file never holds the page.
const question = loadQuestion().catch(() => undefined)
void here.first().catch(() => undefined).then(() => Promise.race([question, new Promise(done => setTimeout(done, 300))])).then(() => {
  root.className = ''
  const app = createRoot(root)
  if (!window.duckGuard?.(app)) app.render(<StrictMode><BrowserRouter useTransitions={false}><Pages /></BrowserRouter></StrictMode>)
})
