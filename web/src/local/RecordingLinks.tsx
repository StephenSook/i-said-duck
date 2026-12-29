import { Link } from 'react-router'
import { recordings } from './recordingMaps.ts'
import type { ComponentProps } from 'react'
import type { Content } from '../content.ts'
import { RecordingChoice } from './RecordingChoice.tsx'
import { recordingsForScene, runLabel } from './recordings.ts'

type Editor = Omit<ComponentProps<typeof RecordingChoice>, 'runs'> & { content: Content; sceneId: string | null }

export default function RecordingLinks({ editor }: { editor?: Editor }) {
  if (editor) {
    const { content, sceneId, ...props } = editor
    return <RecordingChoice runs={sceneId ? recordingsForScene(content, sceneId) : []} {...props} />
  }
  return <details className="card mt-4">
    <summary className="min-h-12 cursor-pointer py-3 font-bold">Recorded people on a made-up map</summary>
    {recordings.recorded.map(run => <Link className="block min-h-12 py-3 underline wrap-anywhere" key={run.id}
      to={'/?recording=' + run.id + '#' + new URLSearchParams({ round: run.sceneId, step: 'draw', words: run.wording })}>
      {runLabel(run)} {run.group} "{run.wording}"
    </Link>)}
  </details>
}
