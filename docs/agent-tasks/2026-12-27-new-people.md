# New people on every page

Tool: Claude Code, outside Air, in its own copy of the repo.

Asked: redraw everybody on the site from the approved set of drawings, so skin, hair and hands look natural and the same everywhere. Keep the props, sizes and places, so no page moves. Give three quiet states a drawing: no connection, nobody has joined yet, and a page that is not there.

Raw result: `git show 1d5c3cf` for the drawings and the check, `git show 2f98e17` for the pages and `git show 09915ca` for the tests, as the agent wrote them.

How it works: the drawings are numbers in `tools/art`. `pnpm art` prints them into `web/src/art`, and `pnpm check` fails when a printed file does not match. The check was seen to fail on a changed file and on a file nothing prints.

Failed on the way: a plug and the coach's fingers covered the map and a sentence at some sizes, and the test for that found it. The coach's white headset ran into the white menu, so she stands a little lower. On a phone the wires crossed two faces, so everybody in the row now looks the same way. The first drawing for "This page did not load" was in its own file, which cannot load either, so that page now uses the small one inside the script.

Heavier: the script and styles for the first page grew by about 1 KB, to 126 KB, and the part that loads right behind it by about 10 KB.

Not tested: a real phone, a screen reader, and any browser other than Chromium.

A person changed or refused: nothing yet. The task said the drawing style was approved before it started. No person has reviewed these pages.

Commits: 1d5c3cf, 2f98e17, 09915ca, 1068cfe

After the first push the robot failed on GitHub. It pressed a link in the phone menu while the menu was still swinging shut. The same three presses failed 8 of 8 times here, and 8 of 8 on main too, so the drawings did not cause it. The robot now waits until nothing moves. The same three presses then passed 8 of 8 times.
