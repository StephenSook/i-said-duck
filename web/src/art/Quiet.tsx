const at = {
  /** Five seats and five headsets, each left the way its person would leave it. */
  seats: new URL('./scenes/empty-chairs.svg', import.meta.url).href,
  /** The coach talks on. The cable is out of its socket. */
  unplugged: new URL('./scenes/unplugged.svg', import.meta.url).href,
  /** One loose plug, and the duck looks the other way. Small enough to travel inside the script, so it is there with no connection too. */
  plug: new URL('./scenes/loose-plug.svg', import.meta.url).href,
}

/** A quiet state: nobody here yet, no connection, no such page. The words beside it already say it, so a screen reader skips the drawing, and nothing is missing when it does not come. */
export const Quiet = ({ what }: { what: keyof typeof at }) => <img className="quiet-art" src={at[what]} alt="" onError={(e) => { e.currentTarget.hidden = true }} />
