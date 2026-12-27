import { resolve } from 'node:path'

// DrawPad has no controlled draft API. Only this separate build adds initial
// values and a layout callback. Leave pointer handling and lock logic intact.
const resume = {
  name: 'resume-pad',
  enforce: 'pre',
  transform(code: string, id: string) {
    if (!id.endsWith('/web/src/draw/DrawPad.tsx')) return
    const edits = [
      ['const id = useId()', 'const {initial,save} = useContext(PadContext); const id = useId()'],
      ['(slot ? kept<Pad>(slot) : null)', 'padOf(initial)'],
      ['const ready =', 'useLayoutEffect(() => save(draft), [pad]); const ready ='],
    ] as const
    for (const [before, after] of edits) {
      if (!code.includes(before)) throw Error('Update the marks adapter for DrawPad')
      code = code.replace(before, after)
    }
    return (
      "import {useContext,useLayoutEffect} from 'react'; import {PadContext, padOf} from '../../../tools/marks/context.ts';\n" +
      code
    )
  },
}
export default {
  publicDir: resolve(import.meta.dirname, '../../web/public'),
  resolve: {
    alias: {
      react: resolve(import.meta.dirname, '../../web/node_modules/react'),
      'react-dom': resolve(import.meta.dirname, '../../web/node_modules/react-dom'),
    },
  },
  plugins: [resume],
}
