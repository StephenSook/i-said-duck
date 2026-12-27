# First iPhone and iPad app

Tool: Claude Code, outside Air. It worked in its own copy of the repo, with the Xcode command line tools and simulators.

Asked: play one made-up round alone on an iPhone and an iPad, with no network. Then three more rounds of work: refuse a walk nobody could finish in time, let the coach change her words and try them on a similar round, and add "Stay here". The app must refuse what the website refuses, in the same words.

Raw result: `git show 9d133d3dea` and `git show 2e64021e87` for the first app, `git show b4b88cbf8e` for the refusals, and `git show 7936561813c7e2` and `git show 2966ed78cb` for staying, as the agent wrote them.

Failed on the way:

- The app froze on an iPad held sideways. A simulator test found it, fixed in 690b37c787.
- It took a walk that nobody could finish before the round ends. Two outside reviews found it, not our tests. It now uses the website's rule. 40,000 made-up drawings, some of them staying, got the same answer from both.
- The first test for text fields that stayed too tall passed with the fault still there. It was written again.
- It worked out the end of the round from the entry. It now reads the end from the record.
- The point of each arrow was drawn past the end of its path, so somebody who stopped just outside the ring looked inside it. The same fault was found on the website first. Fixed in 6201b1b3bf27.

Known fault: when an iPhone was let turn sideways in a test build, the main button stayed behind the keyboard at the largest text size. We did not find the cause. The app keeps an iPhone upright, so nobody meets it today.

Later the same day it ran on a real iPhone 17 Pro. In the first run 9 of 12 screen tests passed. Two more passed when repeated: a notification had covered the button in one of them. The last one failed twice, because the contrast check measured a link that was scrolled away under the battery. We corrected the check, and it passed.

Not done: it has not run on a real iPad. The tests read what the screen reader is told, but nobody has listened to it. The app shows the arrows and does not count plans or say who covers the spot. That waits for the shared reader.

A person changed or refused: nothing yet. No person has reviewed it.

Commits: 35da4c4af6, ff851a0293, 019972034c, d741388683, 3a48bb6d9e, 88cb7f1b9d, 1d470afa76, 2e64021e87, 9d133d3dea, b62a7addae, 690b37c787, 05c010a8f2, 73b4fa0974, b4b88cbf8e, 9ac46e57da, 1bf6db01d9, 69fd117a8b, b78c45a72a, a77850fc31, d7f202b11c, 7936561813c7e2, 2966ed78cb, 986d3323817c, 6201b1b3bf27
