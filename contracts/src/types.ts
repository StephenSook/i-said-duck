// The one contract between web, server, reader and both phones.
// Draft from section 9 of the plan. Stephen and Pravin both approve it before it is frozen.
// Units: 1 = 1 metre on the map. x goes right, y goes down.

export type Seat = 1 | 2 | 3 | 4 | 5
export type Role = 'coach' | 'screen' | Seat
export type Point = { x: number; y: number }                          // map units, 1 m
export type Cell = { x: number; y: number; level: number; count: number }   // rounded to 1 m, counts only
export type Stamp = { ability: string; at: number } | null            // at = 0..1 along the path
export type Draft = { path: Point[]; leaveAt: number; stamp: Stamp; endLevel: number; strokeMs?: number[]; hold?: true }  // leaveAt = seconds after the freeze. strokeMs is for playback only. hold = stays on their dot: one point, leaveAt 0
export type Answer = Draft & { seat: Seat; roundId: string }          // seat and roundId added by the server
export type Reason = { word: string; basis: 'took-it-this-way' | 'chose-it'; feel?: 'sure' | 'guessing' }   // feel: left out = the player did not say. Like the word, nobody sees it before the reveal
export type Count = { hits: number; rounds: number; series: number; from: string; to: string }
export type RoundBox = { hit: boolean; part: 'early' | 'later'; match: string; date: string | null; roundNumber: number | null; stood: Point | null; event: string; patch: string  // match = 'M1', 'M2', never a series id
  opponent: string | null; agent: string; weapon: string | null; comp: string[]                 // null means not shown
  window: 'buy' | 's0to20' | 's20to40' | 'after' | null }
export type Habit = { id: string; team: string; map: string; side: 'attack' | 'defence'
  agent: string; ability: string; patch: string; early: Count; later: Count
  spot: Point[]; spotLevel: number; cells: Cell[]
  others: Count; range: [number, number]; boxes: RoundBox[]    // early and later are counted from boxes
  timing: { buy: number; s0to20: number; s20to40: number; after: number }
  state: 'alive' | 'unclear' | 'dead'; thin: boolean; quality: '5hz' | '1hz'
  roster: 'same-five' | 'changed' | 'unknown'; byEye: { confirmed: number; watched: number } }
export type HabitEarly = Omit<Habit, 'later' | 'state' | 'boxes'> & { boxes: RoundBox[] }   // early boxes only
export type HabitAnswer = { habitId: string; ability: string; agent: string; from: Point; window: RoundBox['window']; teams: number; count: Count }
export type WeaponView = { team: string; map: string; side: 'attack' | 'defence'; weapon: 'Operator' | 'Odin'; held: Count; bought: number; kept: number
  agents: { agent: string; rounds: number }[]; moved: number; forward: number; back: number; early: number; late: number; cells: Cell[] }
export type Place = { name: string; at: Point; level: number; routeFrom: Record<Seat, Point[]> }
export type Limits = { topSpeed: number; roundEndsAt: number }
export type Notes = { habitId: string; text: string; early: Count; spot: Point[]; spotLevel: number }   // shown before drawing
export type PublicScene = { schema: 1; madeUp: boolean; id: string; map: string; side: 'attack' | 'defence'; freezeSecond: number
  quality: '5hz' | '1hz'; floor: 'footsteps' | 'hand'
  players: { seat: Seat | null; agent: string; ours: boolean; x: number; y: number; level: number; ageSeconds: number }[] }  // seat is null for enemies. Only enemies marked as known
export type SceneRecord = { schema: 1; scene: PublicScene; habitId: string; spot: Point[]; spotLevel: number; similarId: string; entryAt: number; roundEndsAt: number   // both in seconds after the freeze. The gap between them differs from scene to scene, or a phone could subtract and learn entryAt. Task 5 writes it, Task 7 reads it
  pickedBecause: string; approvedBy: 'coach' | 'us'; approvedAt: string; use: 'solo' | 'room' }
export type Goal = { who: 'one' | 'any'; how: 'clear-with-ability' | 'go-around' | 'ignore'; grade: 'best' | 'fine' }
export type Reading = { owner: 'nobody' | 'one' | 'many'; seats: Seat[]; usedAbility: Seat[]
  arrivals: { seat: Seat; at: number | null; cleared: boolean }[]; groups: Seat[][]
  uncoveredFor: number; goalsMet: boolean[]; sure: boolean }
export type Round = { id: string; scene: PublicScene; roundEndsAt: number; notes: Notes; wording: string; sealHash: string; sealedAt: string }
export type SeatState = 'answered' | 'no-answer' | 'locked-not-opened' | 'opened-late' | 'did-not-match' | 'refused'   // the last four only in a nearby room. refused = it matched, but nobody could run it, on time or late
export type Card = { who: string; withWhat: string; when: string; skipIf: string; leftOpen: boolean; early: Count; later: Count; others: Count }
export type Shown = Round & { kind: 'first' | 'new-words' | 'same-words'; answers: Answer[]; seats: { seat: Seat; state: SeatState }[]
  goals: Goal[]; salt: string; entryAt: number; reading: Reading; habit: Habit; reasons: { seat: Seat; reason: Reason }[]
  coachReading?: Seat[] | 'unsure'   // who the coach says cleared the spot, beside our own reading. [] = nobody. Left out = our reading stands
  feelCount?: { sure: number; guessing: number } }   // how many players said so. A live room sends this in place of `feel`, so nobody learns who. Left out = nobody said
export type RecordedRun = { id: string; sceneId: string; wording: string; kind: Shown['kind']; people: number; recordedOn: string
  madeUp: boolean; sawRoundBefore: boolean; answers: Answer[]; reasons: { seat: Seat; reason: Reason }[] }
export type SavedSession = { id: string; rounds: Shown[]; card: Card; line: string; savedAt: string }
export type View =
  | { phase: 'lobby'; seats: { seat: Seat; joined: boolean; code: string | null }[]; habits: HabitEarly[] | null }   // only the coach gets the codes, and the habits she can pick from
  | { phase: 'waiting-for-coach' }
  | { phase: 'writing'; roundId: string; scene: PublicScene; notes: Notes; habit: HabitEarly; before: Shown | null
      seats?: Seat[]; habits?: HabitEarly[] }   // coach only. before = the round being reworded. seats = who has used their code, numbers only. habits = what she can still pick, until a round has been shown
  | { phase: 'drawing'; round: Round; mine: Answer | null; myReason: Reason | null }
  | { phase: 'coach-waiting'; round: Round; lockedCount: number; reasonCount: number; revealFrom: string; goals: Goal[]; habit: HabitEarly }
  | { phase: 'revealed'; now: Shown; before: Shown | null; control: Shown | null }               // control = the same-words group
  | { phase: 'guessing'; round: Round; aboutSeat: Seat; myGuess: Draft | null }                 // optional, never scored or saved
  | { phase: 'finished'; line: string; card: Card; mine: string | null }
export type ClientMsg = { type: 'hello'; seatCode: string } | { type: 'hello'; token: string }
  | { type: 'pick'; habitId: string } | { type: 'lock'; roundId: string; draft: Draft }
  | { type: 'seal'; roundId: string; wording: string; goals: Goal[] } | { type: 'reveal'; roundId: string }
  | { type: 'reason'; roundId: string; reason: Reason } | { type: 'next'; roundId: string }      // the server picks the approved similar round
  | { type: 'guess'; roundId: string; aboutSeat: Seat; draft: Draft } | { type: 'skip-guess'; roundId: string }
  | { type: 'coach-reading'; roundId: string; coachReading: Seat[] | 'unsure' | null }         // null takes the correction away
  | { type: 'finish'; roundId: string; who: string; withWhat: string; when: string; skipIf: string; leftOpen: boolean }
  | { type: 'new-code'; seat: Seat }                                                          // coach only. The old code, key and line of that seat stop working
export type ServerMsg = { type: 'welcome'; role: Role; token: string } | { type: 'view'; view: View }
  | { type: 'refused'; field: string; why: string; fix: string }
  | { type: 'new-code'; seat: Seat; code: string }                                            // only to the coach's line that asked. Never in a view
// A room with no server. Changed on December 27 to close four ways to cheat. Pravin and Stephen approved all of it.
// The two `signature` fields for the fourth, in commit and list, are commit de6ff33.
export type NearbyMsg = { type: 'join'; seatCode: string; keyHash: string }                    // keyHash covers the room, the seat and the key, and comes before any key is shown
  | { type: 'joined'; keyHashes: (string | null)[] }                                           // five places, null = an empty seat. Joining is closed for good
  | { type: 'key'; seat: Seat; phoneKey: string } | { type: 'keys'; phoneKeys: (string | null)[] }   // five places
  | { type: 'round'; round: Round }
  | { type: 'commit'; roundId: string; seat: Seat; hash: string; signature: string }   // signature covers the room, the five keys, the whole round, the seat and the hash
  | { type: 'list'; roundId: string; hashes: (string | null)[]; signatures: (string | null)[] }   // five places each, null = no answer. The signature from each lock. A place has both or neither
  | { type: 'list-signed'; roundId: string; seat: Seat; signature: string }
  | { type: 'all-signed'; roundId: string; signatures: (string | null)[] }
  | { type: 'open'; roundId: string; seat: Seat; draft: Draft; secret: string }
  | { type: 'reason'; roundId: string; seat: Seat; reason: Reason }
  | { type: 'opened'; roundId: string; arrows: { answer: Answer; secret: string; late: boolean }[] }   // every phone checks each one against the signed list
  | { type: 'coach-open'; roundId: string; goals: Goal[]; salt: string }

// Web replies. Tokens and keys go in headers or bodies, never in a link.
export type RoomCreated = { roomId: string; coachToken: string; screenCode: string; seatCodes: string[] }   // five codes, seat 1 first
export type SessionCreated = { id: string; deleteKey: string }                                 // only the coach ever gets the key
export type SessionClosed = { id: string; round: Round }                                        // before this visitor locks: no arrows, goals, reading or later count
export type SessionOpened = { visitorToken: string; session: SavedSession; mine: Draft }       // after they lock
export type Fault = Omit<Extract<ServerMsg, { type: 'refused' }>, 'type'>                       // every web error
