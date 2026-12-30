// Tests may read a file of ours as text.
declare module '*?raw' {
  const text: string
  export default text
}
