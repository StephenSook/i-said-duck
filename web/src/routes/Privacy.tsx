import { Standing } from '../art/Figures.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'

const sections = [
  {
    title: 'Your browser', seat: 1, doing: 'draws', ground: 'bg-deep-sky',
    text: 'Drafts, arrows, rounds and room keys can stay until you close this tab. Practice links include words and goals. Hint settings and delete keys never expire.',
  },
  {
    title: 'Live rooms', seat: 5, doing: 'waits', ground: 'bg-night',
    text: 'For 24 hours after opening, the server keeps numbered seats, keys, words, goals, arrows, reasons and cards.',
  },
  {
    title: 'Saved sessions', seat: 3, doing: 'sees', ground: 'bg-mint',
    text: 'Revealed rounds, cards and the latest 50 visitor answers stay until deleted. Anyone with the link can lock an arrow to see the others.',
  },
  {
    title: 'Delete a session', seat: 4, doing: 'waits', ground: 'bg-sun',
    text: 'Coach, reopen the link in the same browser. Press "Delete this session", then "Yes, delete it". Our host keeps 7 days of history.',
  },
] as const

export function Privacy() {
  return (
    <Shell tone="paper" title="Privacy" loops>
      <Title lines={['Privacy']} size="xl" />
      <p>No accounts, ads or tracking. Leave names out.</p>
      <div className="how">
        {sections.map(({ title, seat, doing, ground, text }) => (
          <section key={title}>
            <div className={`how-art ${ground}`} aria-hidden="true"><Standing seat={seat} doing={doing} /></div>
            <div>
              <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">{title}</h2>
              <p className="m-0">{text}</p>
              {seat === 1 && <p className="mb-0">Tick the box under "Sentences tried here" so sentences stay on this computer across visits. Untick it or press "Delete all sentences".</p>}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-16 pt-6">
        <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">Phone apps</h2>
        <p className="mt-0">Both keep your practice round and drafts until you start again. Live drafts, waiting answers and your last instructions expire 24 hours after saving. Apps clear expired saves when reading them.</p>
        <p>Android keeps links and seat keys for up to four rooms. They expire 24 hours after their last save.</p>
        <p>On iPhone and iPad, seat keys have no time limit. "Forget rooms" clears keys, codes and the last link. The camera scans room codes.</p>
        <p>Both apps remove seats when they see rooms close.</p>
        <p className="mb-0">Contact us on <a className="underline" href="https://github.com/StephenSook/i-said-duck/issues" rel="noreferrer" target="_blank">GitHub Issues</a>.</p>
      </div>
    </Shell>
  )
}
