# How it looks, moves and sounds

**Loud frame, quiet centre.** The page is a bright cut-out world. The one thing you came for sits in the middle of it, calm, and can be read in two seconds.

The sentence, the map, every count and the result card never bounce, tilt or fade slowly. Everything around them may.

## Colour

Colour says where you are.

| Page | Colour | Means |
|---|---|---|
| Sun | `#ffc93c` | You are a player |
| Pale sky | `#d3f1ff` | You are the coach |
| Night, with a white card | `#2b2a7c` | This is the answer |
| Paper | `#f4f1e6` | This is the proof |
| Pale mint | `#d3f5e6` | You are lost (404) |

The story page is the one exception. It goes through sun, coral, paper and mint in big slanted blocks, because it tells one story from top to bottom.

| Name | Hex | Used for |
|---|---|---|
| Ink | `#0a1a33` | All text, your own arrow, main buttons |
| White | `#ffffff` | Cards |
| Pale sun | `#fff1bf` | A chosen answer, small tags |
| Sky | `#00aeef` | Shapes and drawings. Never under white text |
| Deep sky | `#0067b8` | Team arrows, links |
| Coral | `#ff5a36` | Big shapes and drawings. Never small text |
| Deep coral | `#c2321a` | The uncovered spot, enemies, big warnings |
| Pale night | `#e2e0fa` | Pairs with night |
| Mint | `#2fc48d` | Shapes and drawings |
| Deep mint | `#0b6b4c` | Titles on pale mint |

- One pair of colours per area. One loud thing per screen.
- Small text has a contrast of at least 4.5. Large text and shapes that carry meaning have at least 3.
- Nothing is told by colour alone. A word, a number or a shape says it too.
- No green for right. No red for wrong. No five colours for five players.
- Heat on the map goes light to dark in one hue: `#6fb2de`, `#3a8fce`, `#0067b8`, `#003f78`, with the number printed on it.
- Plum, `#8c0068`, is only for the dashed rings on the habit map that show where a throw could land.

## The map

- Team arrows are deep sky, numbered 1 to 5 at the start dot. The arrowhead shows its second.
- Your arrow is ink, twice as thick, tagged "You", with a paper gap around it.
- An arrow is a smooth drawing of the path somebody drew. It starts and ends at the same points, stays within a finger's width of the path, goes through no wall, and is in the spot at exactly the same moments as the path, also in the replay. If no curve can do that, the page draws the raw path. The answer always comes from the raw path.
- The tip of an arrowhead is exactly where the player stops. A slip of less than a finger's width at the very end does not turn the head round or leave a line past it.
- When a move is so short that the name on the dot would hide the head, the dot shows only the seat number, with the head on top. An end that lies on the dot itself is a white tick. The dot and the end never shift.
- A slip is decided on the path somebody drew, never on the curve, so the pad and the reveal always point the same way.
- A group gets the exact name of a place only when each of them stops there.
- A label covers no player and no arrowhead, and as little of any line as it can.
- The spot is an ink ring with a word. It fills with deep coral stripes, and the word "Open", only while nobody covers it.
- Enemies are deep coral diamonds marked E.

## Letters

- Big titles use Google Sans Flex in capitals, stretched 1.35 times tall. The web font fixes width at 25, weight at 1000 and roundness at 100. Check the gaps inside a, e, g, s, B, R, 8 and 6 at both first title sizes. Body text uses Nunito.
- The counting tables on the habits page use JetBrains Mono for their numbers, so the digits line up. It is used for digits only. The big count stays in Nunito: the lighter digits made it weaker.
- All three fonts are self-hosted, with their licences beside them.
- A normal heading always holds the words. Titles sit left. Capitals are for giant titles only.
- A title is rejected if a letter closes up, if it is cut off, or if it breaks at 200% zoom or on a 360 px phone.

| Text | Laptop | Phone |
|---|---|---|
| First title | 88 px, 2 lines | 48 px, 3 lines |
| Title on a working screen | up to 64 px | 40 px |
| The answer | 72 px | 48 px |
| Body | 18 px | 17 px |
| Smallest | 14 px | 14 px |

## Space and shape

- 12 columns on a laptop, gap 24, side margin 48. 4 columns on a phone, gap 16, margin 16.
- Spacing is one of 4, 8, 12, 16, 20, 24, 32, 48, 64, 96 or 128.
- Text lines up on the left. The wide page edge and the space above the story skip link follow the screen size.
- Buttons are at least 48 px high, 8 px apart.
- The home link keeps its place and name. Scroll down to see just the duck. Scroll to the top for the full name. The small mark has an ink circle on light pages and a white circle on night.
- Corners mean something. A full pill can be pressed. 24 px is a card. 12 px is a part inside a card. 0 is a block of colour.
- No soft shadows, no gradients, no thin outlines. Depth comes from overlap, tilt and colour.

## First screen

Sun, edge to edge. The title sits in columns 1 to 7. A white card holds the sentence, the map and one button in columns 1 to 8. The coach stands in columns 8 to 12 on the bottom edge, as tall as the title and card together. One arm or prop crosses the card's edge. It never covers words or a control. On a phone the figure peeks over the top of the card, 96 px at most.

The button shows without scrolling at 1366 x 768 and 390 x 844. If things do not fit, the drawing shrinks first, then the map, never the button.

## The answer

Night, with one white card. Five faces look over its top edge. On a laptop the map is on the left. The title, one line, a table of who goes where and when, and the one next button are on the right, all in view at 1366 x 768. What can wait sits below. On a phone the map comes first, then the title.

## The coach on other screens

She stands beside the card on a wide screen and looks over its top edge on a narrow one. Never both. The parts are in `web/src/ui` (bar, title, poster) and `web/src/art` (people), and every page uses the same ones.

## Motion

| Move | Time | Used for |
|---|---|---|
| `open` | 0.9 s | The first title, once per visit |
| `sheet` | 0.4 s in, 0.2 s out | Detail sheet |
| `pop` | 0.8 s, 0.06 s apart | The five faces coming up at the answer |
| `press` | 0.12 s, to 0.97 | Every button |
| `hover` | 0.4 s, to 1.06 | Big buttons, mouse only |
| `swing` | 0.5 s in, 0.2 s out | Menu |
| `turn` | 1 s | Scene wheel |
| `throw` | 1 s, tied to scroll | Card stack on the story page |
| `frame` | 0.8 s | Double picture frame |
| `sweep` | 0.7 s | Paint curtain between pages |
| `draw` | 0.6 s, no bounce | All five arrows, together |
| `idle` | 4 to 8 s loops | Blinks and small moves, only on screen |

1. The page works before anything moves. The first click does what you asked and ends the opening.
2. Every move can be interrupted. Things leave faster than they arrive.
3. Only position, turn, size and see-through change.
4. Pages start still. Motion turns on only if the device allows it. With reduced motion you get the finished picture at once.
5. Anything started from the keyboard changes at once.
6. One button pauses all loops for this visit. They run only on screen in a visible tab. They stop while somebody draws. Only the story page smooths scrolling.
7. Product pages move with plain CSS, off the main thread. The motion library loads only on the story page and the kit page.
8. The reveal: dots at 0.30 s, all arrows from 0.45 to 1.05 s, still until 1.65 s, then the spot, the sentence at 2.10 s and the button at 2.40 s. Any click jumps to the end.

## Drawings

- Flat shapes in our colours. No outlines around figures. One corner radius, one face style, one head-to-body ratio.
- Six adults doing a real job: one coach and five players who differ by hair, shape and clothes. Calm faces. Nobody looks like a game character or a real person.
- The joke: one of the five always has the duck. It never sits beside a number, and never marks a player as wrong.
- One wire leaves the coach and splits into five.
- In the phone apps the people stand where the phone website has them. With very large text, or on a phone that lies down, they leave first. A screen reader never hears about them.
- Every drawing is an SVG in this repo, on named layers, with a note on how it was made.
- The big scenes are files in `web/src/art/scenes`. They come from the same kit as the people, so run `pnpm art` after a change. No code changes. The tests say what a file must be.
- The three screens on the story page are pictures of the running site. When a test says they are old, run `pnpm build && pnpm shots`.
- Skin, hair and cloth tones only drawings may use: #d08a55 #ab6638 #e0663f #7d4630 #5b2e1f #a8432c #f6c7a0 #dd9a70 #f28a66 #a8683f #844a2a #c9502f #e8ae72 #c78547 #ee7d50 #c98f5e #a56d42 #d9683f #d9dce3 #4a2a20 #4a1220 #1f9f71 #167a56. A page never uses them.
- The people come from one kit in `tools/art`. Change a drawing there and run `pnpm art`. It prints the files for the website, the Android app and the iPhone app. A check fails when a printed file does not match.

## Words

- Say what happens: "Show all five", never "Submit". The same thing keeps the same name.
- One line of guidance on a screen, at most.
- "The words left this open." Never "Player 3 was wrong."

## States

Loading keeps its final size. Empty shows the button that fills it. An error says what failed and what to do, and keeps your sentence and your arrow. Offline and slow both say so.

## Limits

| Check | Limit |
|---|---|
| Sent before the first button works: page, styles and scripts | 150 KB |
| Fonts, counted on their own | 80 KB |
| All scripts on first load | 250 KB |
| Everything on first load | 900 KB |
| First button, slow phone | 2.5 s |
| First button, laptop | 1.0 s |
| Largest picture or text, slow phone | 2.5 s |
| Animation frame limit | 34 ms |
| Frames above animation frame limit | 5 % |
| Longest animation frame | 200 ms |
| Tracking and cookie boxes | None |

Sizes are compressed. Fonts have their own row because the button does not wait for them: the words show in a font of the device until ours arrive. A test holds the fonts back and presses the button.
