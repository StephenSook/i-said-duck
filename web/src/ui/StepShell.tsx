import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import { Shell } from './Shell.tsx'

const StepSaved = createContext(true)

// Keep trying to save drafts, but give one warning when the whole step is at risk.
export function StepShell({ saved, children, ...props }: ComponentProps<typeof Shell> & { saved: boolean }) {
  return <Shell {...props}>
    {!saved && <p role="status" className="fault mt-0 mb-3 print:hidden">Not saved. Keep this page open.</p>}
    <StepSaved value={saved}>{children}</StepSaved>
  </Shell>
}

export function DraftWarning({ children }: { children: ReactNode }) {
  return useContext(StepSaved) ? <p className="fault m-0" role="alert">{children}</p> : null
}
