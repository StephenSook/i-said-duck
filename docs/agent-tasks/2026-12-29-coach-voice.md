# Hear the coach

I worked outside Air because Stephen assigned this repo copy to Codex.

Stephen asked for an optional clip of the coach's own sentence in each recorded round. It needs separate written consent. No voice ships yet.

## Add a real clip

1. Get written permission to publish the coach's voice. Keep it private, separate from permission for the arrows. Confirm the same five people drew every round.
2. Save the reply after locking as `private/saved.json`. Use a made-up map. Put the clean clip in `private/round-1.mp3`. Keep the originals out of public folders.
3. Listen to the entire clip. Check for names, private details and other voices. Keep only the sentence. Use MP3, at most 20 seconds and 400,000 bytes. Leave room for encoder padding. If the script finds tags, export again with metadata off. For example, with FFmpeg installed, run `ffmpeg -i private/original.m4a -map 0:a:0 -map_metadata -1 -c:a libmp3lame -b:a 96k -id3v2_version 0 -write_id3v1 0 private/round-1.mp3`. Listen again.
4. Replace the example dates and group below. The dates are made up (`madeUp: true`). The first date covers arrows. The date inside `--voice` covers public voice use. Round numbers start at 1. Reuse the group label for the same five people.
5. Preview from the repo root. If the words match, use `--spoken 1:same`. If they differ, replace it with the exact spoken words, for example `--spoken "1:Clear the box now."`. Repeat both flags for each additional clip in the same import. Omit both for silent rounds.

   ```sh
   node --import tsx scripts/add_recording.ts private/saved.json --people 5 --group "Group 1" --consent 2030-01-03 --voice "1:2030-01-04:private/round-1.mp3" --spoken 1:same
   ```

6. If the original room ID differs, include `--room` with that ID. For new written sentences, preview with bare `--approve-words`. Check each sentence for private details. Repeat `--approve-words` with each approved sentence in quotes.
7. Check the preview against the recording and both permissions. Run the same command with `--add`, keeping any changes from steps 4 to 6. Add the session once.

   ```sh
   node --import tsx scripts/add_recording.ts private/saved.json --people 5 --group "Group 1" --consent 2030-01-03 --voice "1:2030-01-04:private/round-1.mp3" --spoken 1:same --add
   ```

8. Check the public copy under `web/public/voices/` and its entry in `web/src/source/voices.json`. Run `pnpm check` before release. Follow [the room release steps](2026-12-28-recordings-from-rooms.md) for a room map.

## What changed

- The importer checks dates, round numbers, captions, file size, MP3 frames, duration and tags. It gives each public file a name based on its bytes. The web list links clips to the group, session position, round, date and written sentence.
- The drawing page, reveal, retries and comparison offer "Hear the coach" once per recorded round with sound. A press sets the audio address. The next pauses it. Leaving stops playback. Arrival notes and voices take turns. A different caption stays beside the original sentence the five answered.
- The browser asks for no microphone and sends no clip to the room server. Both phone apps keep their existing files. A test wrote both files twice and compared their bytes with and without a clip.
- Without clips, the privacy page stays the same. With clips, shorter headings and the shorter contact line make room for "We publish voices with written consent." Both versions passed the 310-word check.

## Checks and limits

- Tests first. The importer and rendered page tests failed on the old code. The privacy test failed before the notice and again at 316 words before the cuts. All 50 focused tests passed on Node 24.
- Tests generate a short MP3 test tone in memory. I also converted it locally with FFmpeg. The importer accepted clean MP3 and M4A files and rejected both formats with an artist tag or over 20 seconds. Temporary files were removed.
- One full Vitest run with three workers passed 1,980 tests with one skip. The first and last full runs hit the same 20-second timeout in the existing 700-room test in `no-clash.test.tsx`. The last run passed 1,979 with one skip and one timeout. All 42 tests in that file passed alone with the same limit. All 26 phone script tests passed.
- Type checks, lint, build, size, leak scan and diff checks passed. The drawing step first exceeded its limit. Loading the control separately brought it to 19,705 compressed bytes under the 19,800 limit.
- The sandbox blocked the tsx pipe in `pnpm check`, local sockets for the server tests and port 4391 for Playwright. Approval requests failed. Playwright listed 33 cases in `whole-recording.spec.ts`. No browser ran. Retry after `pnpm build` with `E2E_PORT=4391 pnpm e2e --workers=2 --reporter=line whole-recording.spec.ts`.
- Browser playback, request timing, keyboard use, reduced motion and widths 320, 390, 768 and 1366 remain unchecked. No native builds, physical devices, real voices or deployment. File checks inspect structure without decoding every sample. A person must check the permission, sound and transcript.

## After the agent

- We ran the browser tests on three sizes. One failed: it looked for the button after the place where the focus was, and the button is before it. The page was right. All 33 pass now.
- A security review found that an M4A file can hide a name or the hour of the recording in many places. We take MP3 only now, and 80 lines of code are gone. The notes about M4A above are from before that.

Not done: a real voice. It needs a person, a yes in writing and somebody who listens to the whole clip.

Commits: 9bf7fb5d312e, 257f72c1e55b
