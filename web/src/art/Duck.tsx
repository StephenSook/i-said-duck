/** The rubber duck, with the same lines as in tools/art/kit.py. It stands on (0, 0) and is about 100 wide. */
export function Duck({ logo = false }: { logo?: boolean }) {
  return (
    <g data-part="duck">
      {logo && <circle cx="6" cy="-52" r="70" fill="#0a1a33" />}
      <path d="M-46 -34C-50 -44 -40 -50 -28 -47C-14 -44 -8 -52 -12 -62C-22 -88 0 -106 20 -100C42 -94 46 -70 34 -54C48 -46 52 -28 44 -14C36 -2 20 0 0 0C-26 0 -42 -14 -46 -34Z" fill="#ffc93c" />
      <path d="M-10 -34C2 -42 24 -40 30 -26C22 -12 0 -10 -10 -20C-15 -25 -15 -30 -10 -34Z" fill="#ffffff" />
      <path d="M38 -82C50 -86 62 -80 62 -74C62 -68 48 -64 37 -68Z" fill="#ff5a36" />
      <circle cx="18" cy="-80" r="5.500" fill="#0a1a33" />
    </g>
  )
}
