import { createContext, useContext } from 'react'
import { madeUp, sample } from '../content.ts'

/** True for everything inside a live room. */
export const InLiveRoom = createContext(false)

export const useRoomContent = () => useContext(InLiveRoom) ? sample : madeUp
