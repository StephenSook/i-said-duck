// The real rooms, with one line of log for each time a room is built in memory. `scripts/room_sleeps.ts` runs this and never deploys it.
// A room that sleeps is taken out of memory, so the next thing that wakes it builds it again.
import worker, { Room as RealRoom, type Env } from '../src/index.ts'

export class Room extends RealRoom {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    console.log('room woke')
  }
}
export { Counter } from '../src/index.ts'
export default worker
