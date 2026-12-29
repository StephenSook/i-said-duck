/** The SQL of `pnpm data:switch delete-everything`. Sessions go with their rounds and answers.
 *  The order matters, because other work can run between two lines. First every version is marked as deleted for good. From then on no upload
 *  can write or finish one, and no room can save from one. What was written before that goes in the lines after it.
 *  A room of a deleted version never opens again, also when the switch is turned on later, and empties itself within a day. */
export const DELETE = [
  'UPDATE match_versions SET ready = -1;',
  "DELETE FROM settings WHERE name IN ('DATA_MODE', 'MATCH_VERSION', 'JUDGE_LINK');",
  'DELETE FROM match_files;',
  'DELETE FROM session_rounds WHERE session IN (SELECT id FROM sessions WHERE from_match = 1);',
  'DELETE FROM session_visitors WHERE session IN (SELECT id FROM sessions WHERE from_match = 1);',
  'DELETE FROM sessions WHERE from_match = 1;',
].join('\n')
