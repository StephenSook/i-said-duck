import { createContext } from 'react'
import type { Draft } from '@duck/contracts'
export const PadContext = createContext<{ initial: Draft | null; save: (draft: Draft) => void }>({
  initial: null,
  save: () => {},
})
