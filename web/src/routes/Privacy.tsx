import { Standing } from '../art/Figures.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'

const sections = [
  {
    title: 'Your browser', seat: 1, doing: 'draws', ground: 'bg-deep-sky',
    text: 'This tab keeps drafts, arrows, rounds and room keys under names starting with "duck-". Practice links include your words. Hint settings and delete keys never expire.',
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
    text: 'Coach, reopen the link in the same browser. Press "Delete this session", then "Yes, delete it". Our free database host keeps 7 days of history. We cannot turn that off.',
  },
] as const

export function Privacy() {
  return (
    <Shell tone="paper" title="Privacy" loops>
      <Title lines={['Privacy']} size="xl" />
      <p>No accounts, ads or tracking. Keep names out of your sentence.</p>
      <div className="how">
        {sections.map(({ title, seat, doing, ground, text }) => (
          <section key={title}>
            <div className={`how-art ${ground}`} aria-hidden="true"><Standing seat={seat} doing={doing} /></div>
            <div>
              <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">{title}</h2>
              <p className="m-0">{text}</p>
              {seat === 1 && <p className="mb-0">Close this tab, press the logo or start over to clear unsaved sentences. Open "Sentences tried here". With the box ticked, current and future sentences stay on this computer across visits. Untick the box or press "Delete all sentences" to erase them.</p>}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-16 pt-6">
        <p className="mt-0">On iPhone and iPad, the camera scans room codes. Android uses pasted links. App seat keys, Android drafts and a round you corrected on Android stay on that phone with no time limit. Start again clears the round.</p>
        <p className="mb-0">Contact us on <a className="underline" href="https://github.com/StephenSook/i-said-duck/issues" rel="noreferrer" target="_blank">GitHub Issues</a>.</p>
      </div>
    </Shell>
  )
}
