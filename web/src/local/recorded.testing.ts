import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server' // eslint-disable-line no-restricted-imports -- Render test pages in memory
import { MemoryRouter } from 'react-router'
import type { Draft } from '@duck/contracts'
import { vi } from 'vitest'
import { rest, Steps } from '../routes/Steps.tsx'
import { SEATS, viewFor, type Room } from './room.ts'

vi.mock('../ui/Shell.tsx', () => ({ Shell: ({ children }: { children: ReactNode }) => children }))
vi.mock('../ui/motion.ts', () => ({ useStill: () => true, useClock: () => [3] }))
await rest()
export const inRouter = (node: ReactNode) => renderToStaticMarkup(createElement(MemoryRouter, null, node))
export const page = (room: Room, mine: Draft | null = null, together = false) => inRouter(createElement(Steps, {
  together, room, side: '', seat: room.phase === 'drawing' ? SEATS[room.now.answers.length] ?? null : null, coach: viewFor('coach', room), saved: true,
  fault: null, tell: vi.fn(), show: vi.fn(), restart: vi.fn(), onRead: vi.fn(), chooseRecording: vi.fn(), mine,
}))
