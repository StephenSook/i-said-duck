import { Standing } from '../art/Figures.tsx'
import { voices } from '../local/voices.ts'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import '../ui/how.css'

const sections = [
  {
    title: 'Browser', seat: 1, doing: 'draws', ground: 'bg-deep-sky',
    text: 'Drafts, arrows, rounds and keys may stay until you close this tab. Practice links carry words and goals. Result links add arrows and cards. Hint settings and delete keys never expire. A site copy stays for offline practice.',
  },
  {
    title: 'Live rooms', seat: 5, doing: 'waits', ground: 'bg-night',
    text: 'For 24 hours from opening, servers keep seats, keys, words, goals, arrows, reasons and cards. Teammate guesses go when arrows open.',
  },
  {
    title: 'Saved sessions', seat: 3, doing: 'sees', ground: 'bg-mint',
    text: 'Revealed rounds, cards and the last 50 visitor answers stay until deleted.',
  },
  {
    title: 'Delete a session', seat: 4, doing: 'waits', ground: 'bg-sun',
    text: 'Press "Delete this session" where you saved it. Hosting history lasts 30 days.',
  },
] as const

export function Privacy() {
  const voice = voices.length > 0
  return (
    <Shell tone="paper" title="Privacy" loops>
      <Title lines={['Privacy']} size="xl" />
      <p>No accounts, ads or tracking. Omit names.{voice && ' We publish voices with written consent.'}</p>
      <div className="how">
        {sections.map(({ title, seat, doing, ground, text }) => (
          <section key={title}>
            <div className={`how-art ${ground}`} aria-hidden="true"><Standing seat={seat} doing={doing} /></div>
            <div>
              <h2 className="mt-0 mb-2 text-2xl leading-tight font-black">{voice && seat === 4 ? 'Delete' : title}</h2>
              <p className="m-0">{text}</p>
              {seat === 1 && <p className="mb-0">Ticked sentences stay on this computer. Untick or press "Delete all sentences". Delete local cards and marks in Coach room.</p>}
            </div>
          </section>
        ))}
      </div>
      <div className="mt-16 grid gap-4 pt-6">
        <h2 className="m-0 text-2xl leading-tight font-black">Phone apps</h2>
        <p className="m-0">Apps keep your practice round and drafts until you start again. Live drafts, waiting answers and your last instructions expire 24 hours after saving. Apps clear expired saves when read.</p>
        <p className="m-0">Android keeps links and seat keys for up to four live rooms, and coach keys, for 24 hours after their last save.</p>
        <p className="m-0">On iPhone and iPad, seat keys have no time limit. Coach keys go when you finish, or 24 hours after an unanswered save. "Forget rooms" clears live keys, codes and links.</p>
        <p className="m-0">Offline rooms use Bluetooth. The camera reads codes and cards. The microphone types words. Neither saves anything. The room file and its key stay until you leave.</p>
        <h3 className="mt-4 mb-0 text-xl leading-tight font-black">{voice ? 'Sharing' : 'What others may see'}</h3>
        <ul className="m-0 grid list-none gap-3 p-0">
          <li><strong>Widget.</strong> Anyone who sees your widget can read your last finished line. On iPhone, "Clear the widget" removes it.</li>
          <li><strong>Lock screen.</strong> Room updates, off by default, show how many locked. They never show your words or arrows.</li>
          <li><strong>NFC tag.</strong> Android coaches can write player links to tags. Anyone with that tag can use the link.</li>
          <li><strong>Backups.</strong> iPhone and iPad backups may include practice and live drafts. Android backups never do.</li>
        </ul>
        <p className="mt-4 mb-0">{!voice && 'Questions? '}<a className="underline" href="https://github.com/StephenSook/i-said-duck/issues" rel="noreferrer" target="_blank">GitHub Issues</a>.</p>
      </div>
    </Shell>
  )
}
