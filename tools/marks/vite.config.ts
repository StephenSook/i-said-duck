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
      ['useState<Point[]>([])', 'useState<Point[]>(initial?.path ?? [])'],
      ['setLeaveAt] = useState(0)', 'setLeaveAt] = useState(initial?.leaveAt ?? 0)'],
      ["setAbility] = useState('')", "setAbility] = useState(initial?.stamp?.ability ?? '')"],
      ['setAt] = useState(0.8)', 'setAt] = useState(initial?.stamp?.at ?? 0.8)'],
      ['const strokes = useRef<number[]>([])', 'const strokes = useRef<number[]>(initial?.strokeMs ?? [])'],
      [
        'const ready =',
        'useLayoutEffect(()=>save(strokes.current.length && strokes.current.length === draft.path.length ? {...draft, strokeMs:strokes.current.slice()} : draft),[path,leaveAt,ability,at]); const ready =',
      ],
    ] as const
    for (const [before, after] of edits) {
      if (!code.includes(before)) throw Error('Update the marks adapter for DrawPad')
      code = code.replace(before, after)
    }
    return (
      "import {useContext,useLayoutEffect} from 'react'; import {PadContext} from '../../../tools/marks/context.ts';\n" +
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
