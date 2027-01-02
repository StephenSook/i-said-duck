import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { URL } from 'node:url'

const app = '../../android/app/src/main/kotlin/com/stephensookra/isaidduck/'
const room = '../../android/room/src/main/kotlin/com/stephensookra/isaidduck/room/'
const kit = '../Packages/DuckKit/Sources/DuckKit/'
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const web = read('../../../web/src/local/room.ts')

test('release notes explain how to keep and delete a session', () => {
  const release = read('../../../docs/APP-RELEASE.md')
  assert.ok(/24 hours after.*opens.*Save for someone new.*until.*Delete this session/.test(release))
})

test('both About pages say what the coach can compare', () => {
  for (const file of ['../App/Screens/About.swift', app + 'screens/LastPages.kt']) {
    assert.ok(read(file).includes('so the coach can compare the plans.'), file)
  }
})

test('Android names the cards that update the widget', () => {
  assert.ok(read(app + 'screens/LastPages.kt').includes('Only solo and nearby cards update the widget.'))
})

const coachRead = read('../../../web/src/reveal/CoachRead.tsx')
for (const [phone, live, form, words] of [
  ['iPhone', '../App/Screens/LiveRoom.swift', '../App/Screens/Reveal.swift', kit + 'Words.swift'],
  ['Android', app + 'screens/OnlineCoachPages.kt', app + 'screens/Reveal.kt', room + 'Words.kt'],
]) {
  test(phone + ' offers the website reading choices in a live room', () => {
    assert.ok(read(live).includes('CoachRead('), 'live coach form')
    const source = read(form) + read(words)
    for (const label of ['I read it differently', 'Use our reading', 'Who clears the spot?', 'One seat',
      'Two or more seats', 'Nobody', 'I cannot tell', 'Which seat?', 'Which seats?', 'Use my reading', 'Cancel']) {
      assert.ok(coachRead.includes(label) && source.includes('"' + label + '"'), label)
    }
  })
}

test('both phones use the same lost-save retry words', () => {
  for (const file of ['../App/Screens/LiveRoom.swift', app + 'screens/OnlineCoachPages.kt']) {
    assert.ok(read(file).includes('One room may be saved. Try again.'))
  }
})

for (const [phone, screen, logic, count] of [
  ['iPhone', '../App/Screens/LiveRoom.swift', kit + 'CoachSession.swift', '\\(count)'],
  ['Android', app + 'screens/OnlineCoachPages.kt', room + 'live/CoachSession.kt', '$count'],
]) {
  test(phone + ' explains how many rooms can retry', () => {
    assert.ok(read(screen).includes(count + ' rooms may be saved. Try again.'))
    assert.ok(read(screen).includes('Trying again.'))
    assert.ok(read(logic).includes('Four rooms still wait for an answer. Try those again first.'))
  })
  test(phone + ' distinguishes first and later storage failures', () => {
    for (const line of [
      'This phone could not keep the delete key, so we did not save it. Try again.',
      'This phone could not keep the delete key. An earlier try may still have saved this room. Try again.',
    ]) assert.ok(read(logic).includes(line), line)
  })
}

test('both phones store the waiting ticket before the save request starts', () => {
  const ios = read(kit + 'CoachSession.swift')
  const android = read(app + 'OnlineCoach.kt')
  const guard = ios.indexOf('!beforeSave()')
  assert.ok(guard >= 0 && guard < ios.indexOf('session.bytes(for: next'))
  const store = android.indexOf('sessions.storeWaiting(this)')
  assert.ok(store >= 0 && store < android.indexOf('send(request, done)'))
  assert.ok(read('../App/RoomLine.swift').includes('waiting session '))
  assert.ok(read(app + 'LiveRoom.kt').includes('waiting-session:$site'))
})

for (const [phone, file, seats] of [
  ['iPhone', '../App/Screens/TableScreen.swift', /^\s*seats$/m],
  ['Android', app + 'screens/TableScreen.kt', /for \(seat in Seat.all\)/],
]) {
  test(phone + ' shows the group count once between the time summary and the seats', () => {
    const page = read(file)
    const summary = page.indexOf('TableWords.window(table)')
    const line = page.indexOf('table.feelLine')
    assert.ok(summary >= 0 && summary < line && line < page.search(seats))
    assert.equal(page.lastIndexOf('table.feelLine'), line)
  })
}

test('VoiceOver reads the private guess in place of the dashed line caption', () => {
  const page = read('../App/Screens/Reveal.swift')
  assert.ok(page.includes('.accessibilityLabel(guess.spoken(in: clock.world))'))
})

test('Android sends goal-only edits to the draft store', () => {
  assert.ok(read(app + 'screens/Start.kt').includes('game::editGoals'))
  assert.ok(read(app + 'Game.kt').includes('putString("goals"'))
})

test('Android queues draft writes and waits at stop', () => {
  const game = read(app + 'Game.kt')
  assert.ok(game.includes('val write = CompletableFuture.supplyAsync'))
  assert.ok(game.includes('main.post'))
  assert.match(read(app + 'MainActivity.kt'), /Lifecycle\.Event\.ON_STOP\)\s*\{\s*game\.keep\(\)\s*words\.flush\(\)/)
})

test('Android keeps unreadable draft fields in the same edit as their replacement', () => {
  const game = read(app + 'Game.kt')
  assert.ok(game.includes('putString("damagedSentence"'))
  assert.ok(game.includes('putString("damagedGoals"'))
})

test('Android distinguishes a dropped seat from a failed join', () => {
  assert.match(read(app + 'screens/LivePages.kt'), /Status\.Failed -> if \(state\.seat == null\) "Could not join" else "Disconnected"/)
})

test('Join passes the notice queue to the protected seat store for cleanup on OK', () => {
  assert.ok(read('../App/Screens/JoinRoom.swift').includes('LastRoom.link(site: game.site, saved: game.saved)'))
  assert.ok(read('../App/RoomLine.swift').includes('saved.onDismiss(LastRoom.readFailed)'))
})

for (const [phone, files] of Object.entries({
  iPhone: [kit + 'Room.swift', kit + 'SavedPlay.swift', kit + 'LiveSeat.swift', '../App/RoomLine.swift', '../App/Screens/LiveRoom.swift'],
  Android: [room + 'Room.kt', app + 'Game.kt', room + 'live/LiveSeat.kt', app + 'LiveRoom.kt', app + 'screens/LivePages.kt'],
})) {
  const source = files.map(read).join('\n')
  test(phone + ' uses the website word limit and fix', () => {
    for (const line of ['Say who, when, and what to do if it changes.', 'One word is longer than 140 characters.', 'Shorten it or split it into smaller words.']) {
      assert.ok(web.includes(line) && source.includes(line), line)
    }
  })
  test(phone + ' tells the player what was lost and how to get back', () => {
    for (const line of ['Could not save your changes.', 'Could not read your saved round.',
      'Could not restore your drawing.', 'Could not save your seat. Keep the app open. We will try again.',
      'Could not restore your seat. Ask the coach for a new link.', 'Could not read the room.', 'Join again']) {
      assert.ok(source.includes(line), line)
    }
  })
}

test('a claimed seat retries the map or asks for a new room', () => {
  const page = read('../App/Screens/LiveRoom.swift')
  assert.ok(page.includes('Button("Try again") { line.maps.retry() }'))
  assert.ok(!page.includes('Open in the browser'))
  assert.ok(page.includes('If it fails again, ask the coach to open a new room.'))
  const failure = page.slice(page.indexOf('if line.maps.state == .failed'), page.indexOf('if let number = player.countdown'))
  assert.ok(failure.includes('line.maps.retry()'))
  assert.doesNotMatch(failure, /new code/i)
})

for (const file of [kit + 'WidgetFacts.swift', app + 'ExtraRules.kt']) {
  test(file + ' uses the same private round alert on both phones', () => {
    const source = read(file)
    for (const words of ['A new round is ready', 'Draw your arrow.']) {
      assert.ok(source.includes('"' + words + '"'), words)
    }
  })
}

test('a round tap can reopen a saved seat without a player link on the Lock Screen', () => {
  const widget = read('../Widgets/DuckWidgets.swift')
  assert.ok(widget.includes('.widgetURL('))
  const game = read('../App/DuckApp.swift')
  assert.ok(game.includes('LastRoom.link(') && game.includes('player.comeBack('))
  // The join page opens by itself when a nearby seat is saved. Only a room that is running may stop the tap.
  assert.ok(game.includes('guard game.line == nil, game.nearby == nil, !game.hosting, let alert = game.lastAlert'))
  const alerts = read(app + 'RoomAlerts.kt')
  assert.ok(alerts.includes('.setContentText(notices.body)'))
  assert.ok(read(app + 'MainActivity.kt').includes('roundTap('))
})

test('the Lock Screen keeps the last update when the line stops', () => {
  const buttons = read('../App/RoomExtras.swift')
  assert.ok(buttons.includes('RoomActivityControl'))
  assert.ok(!buttons.includes('Tell me when something happens'))
  assert.ok(buttons.includes('Keep the app open'))
  // Locking the phone must not take it away: that is the only time anybody sees it.
  assert.ok(buttons.includes('control.old = next != .active'))
  assert.ok(!buttons.includes('.background { control.stop() }'))
  const card = read('../Widgets/DuckWidgets.swift')
  assert.ok(card.includes('Last update'))
  assert.ok(card.includes('if context.isStale { Text("Open the app to see the room now.")'))
  // VoiceOver must drop the round prompt at the same time as the visible text.
  assert.ok(!card.includes('.accessibilityLabel(context.state.text)'))
  assert.ok(card.includes('.accessibilityLabel(visible(context).text)'))
})

test('a new line on iPhone starts on the level of the player', () => {
  assert.ok(read('../App/Screens/Draw.swift').includes('endLevel = scene.players.first { $0.seat == seat }?.level ?? 0'))
})

test('both last-card widgets offer the same practice action', () => {
  const title = 'Start a practice round'
  const intent = read('../Shared/PracticeIntent.swift')
  const ios = read('../Widgets/DuckWidgets.swift')
  const android = read(app + 'LastCardWidget.kt')
  const strings = read('../../android/app/src/main/res/values/strings.xml')
  const layout = read('../../android/app/src/main/res/layout/last_card.xml')
  assert.ok(intent.includes(`static let title: LocalizedStringResource = "${title}"`))
  assert.ok(ios.includes('Button(intent: StartPractice())') && ios.includes('Text(StartPractice.title)'))
  assert.ok(strings.includes(`<string name="widget_practice">${title}</string>`))
  assert.ok(android.includes('R.id.practice_round') && layout.includes('@string/widget_practice'))
})

test('starting again forgets the words, another opening keeps them', () => {
  assert.ok(read('../App/DuckApp.swift').includes('if next == nil { saved.clearSolo() }'))
})

test('coach big screen copy matches on both phones', () => {
  const ios = read('../App/Screens/LiveRoom.swift')
  const iosSeatCode = read('../App/Screens/NearbyCoach.swift')
  const android = read(app + 'screens/OnlineCoachPages.kt')
  for (const words of ['Big screen', 'Share big screen link', 'Share the big screen link', 'Hide code',
    'Open this on a TV or a laptop. Everybody can look at it.']) {
    assert.ok(ios.includes(words) && android.includes(words), words)
  }
  assert.ok(ios.includes('Text("Big screen"') && android.includes('Text("Big screen"'))
  assert.ok(ios.includes('show("screen", "the big screen")') && ios.includes('"Show code for \\(name)"'))
  assert.ok(android.includes('Show code for the big screen'))
  assert.ok(ios.includes('SeatCode(text: link.absoluteString, name: "Big screen")') &&
    iosSeatCode.includes('"\\(name) QR code"'))
  assert.ok(android.includes('Big screen QR code'))
})

for (const [phone, screen, logic] of [
  ['iPhone', '../App/Screens/LiveRoom.swift', kit + 'CoachSession.swift'],
  ['Android', app + 'screens/OnlineCoachPages.kt', room + 'live/CoachSession.kt'],
]) {
  test(phone + ' uses the live coach save and delete words from the website', () => {
    const page = read(screen)
    const website = read('../../../web/src/ui/SaveSession.tsx') + read('../../../web/src/local/session.ts')
    for (const line of ['Let someone new try it', 'Save for someone new',
      'Anyone with the link can read your words. If they hold a name, do not save.',
      'Saved for someone new', 'They draw first, then see the saved answers.',
      'Code for the saved session', 'Copy the link', 'Link copied.', 'Delete this session',
      'Delete this session? Its link will stop working.', 'Yes, delete it', 'Keep it',
      'This session is gone. The link no longer works.', 'Storage is off. Keep this page open to delete the session.']) {
      assert.ok(website.includes(line) && page.includes(line), line)
    }
    // A browser opened from a phone link does not have the app's delete key.
    // The room server has two 410 answers. Only its own words tell a switch from a deleted session.
    const off = 'The match files are closed now.'
    assert.ok(read('../../../server/src/room.ts').includes("no(410, 'session', '" + off + "'") && read(logic).includes(off))
    assert.ok(website.includes('Open the link in this browser to delete the session.'))
    assert.ok(page.includes('Return to this app to delete the session.'))
    assert.ok(page.includes('Share the link'))
    assert.ok(page.includes('SeatCode('))
    const client = read(logic)
    for (const line of ['The link may still work. Try deleting it again.', 'Check your connection.',
      'The room server took too long to answer.', 'The room server could not do that. Try again.',
      'We could not read the room server reply.', 'This session is missing or was deleted.', 'There is no room server here.']) {
      assert.ok(website.includes(line) && client.includes(line), line)
    }
  })
}

for (const [phone, screen, logic, walks] of [
  ['iPhone', '../App/Screens/Draw.swift', kit + 'ToolAt.swift', kit + 'Walks.swift'],
  ['Android', app + 'screens/Draw.kt', room + 'ToolAt.kt', room + 'Walks.kt'],
]) {
  test(phone + ' offers the marked spot in the draw menu', () => {
    assert.ok(read(screen).includes('markedSpot('))
    const label = 'Where they set up'
    assert.ok(read(walks).includes(label) && read('../../../web/src/draw/DrawPad.tsx').includes(label))
  })
  test(phone + ' names the actual tool position on the accessible control', () => {
    const page = read(screen)
    if (phone === 'iPhone') {
      assert.ok(page.includes('Choice(name: "Use it", value: toolPosition(useAt))'))
      assert.ok(page.includes('.accessibilityValue(value)'))
    } else {
      assert.ok(page.includes('toolPosition(game.desk.sketch.position('))
      assert.ok(page.includes('Pick("Use it", position, uses)'))
      assert.ok(page.includes('contentDescription = if (hint == null) "$name, $value"'))
    }
    for (const label of ['At the start', 'At the end', '% of the way']) {
      assert.ok(read(logic).includes(label) && read('../../../web/src/draw/DrawPad.tsx').includes(label))
    }
  })
}

test('coach can reach invitations after picking', () => {
  assert.ok(read('../App/Screens/LiveRoom.swift').includes("Seats and big screen"), "Seats and big screen")
  assert.ok(read('../App/Screens/LiveRoom.swift').includes("taken"), "taken")
  assert.ok(read(app + 'screens/OnlineCoachPages.kt').includes("Seats and big screen"), "Seats and big screen")
  assert.ok(read(app + 'screens/OnlineCoachPages.kt').includes("taken"), "taken")
  for (const file of ['../App/Screens/LiveRoom.swift', app + 'screens/OnlineCoachPages.kt']) assert.ok(read(file).includes('may be taken'), file)
})

test('nearby exits ask first', () => {
  assert.ok(read('../App/Screens/NearbyRoom.swift').includes("Leave that room"), "Leave that room")
  assert.ok(read('../App/Screens/NearbyRoom.swift').includes("Keep it"), "Keep it")
  assert.ok(read('../App/Screens/NearbyRoom.swift').includes("Leave and end the room for everyone?"), "Leave and end the room for everyone?")
  assert.ok(read('../App/Screens/NearbyRoom.swift').includes("Stay"), "Stay")
  assert.ok(read('../App/Screens/NearbyRoom.swift').includes("player.back()"), "player.back()")
})

test('empty answers explain the missing step', () => {
  assert.ok(read('../App/Screens/Start.swift').includes("Choose at least one answer."), "Choose at least one answer.")
  assert.ok(read(app + 'screens/Start.kt').includes("Choose at least one answer."), "Choose at least one answer.")
})

test('return to arrows before starting', () => {
  assert.ok(read('../App/Screens/ChangeWords.swift').includes("Back to the arrows"), "Back to the arrows")
  assert.ok(read('../App/Screens/NearbyCoach.swift').includes("Back to the arrows"), "Back to the arrows")
  assert.ok(read(app + 'screens/Reveal.kt').includes("game.cancelRewrite"), "game.cancelRewrite")
  assert.ok(read(app + 'screens/NearbyPages.kt').includes("Back to the arrows"), "Back to the arrows")
  assert.ok(read('../App/Screens/LiveRoom.swift').includes("Start a new round and leave these arrows?"), "Start a new round and leave these arrows?")
  assert.ok(read(app + 'screens/OnlineCoachPages.kt').includes("Start a new round and leave these arrows?"), "Start a new round and leave these arrows?")
})

test('widget skips the saved room reminder', () => {
  const screen = read(app + 'MainActivity.kt')
  const request = screen.slice(screen.indexOf('LaunchedEffect(pendingPractice'), screen.indexOf('if (replacePractice)'))
  assert.match(request, /session\?\.discarding == false/)
  assert.doesNotMatch(request, /if \(nearby.saved\)/)
  assert.match(request, /remind = false/)
})

test('key wait has a restart', () => {
  assert.ok(read('../App/Screens/NearbyCoach.swift').includes("End this room and open a new one?"), "End this room and open a new one?")
  assert.ok(read('../App/Screens/NearbyCoach.swift').includes("Open a new room"), "Open a new room")
  assert.ok(read(app + 'screens/NearbyPages.kt').includes("End this room and open a new one?"), "End this room and open a new one?")
  assert.ok(read(app + 'screens/NearbyPages.kt').includes("Open a new room"), "Open a new room")
})

test('lost save retries when the phone returns', () => {
  assert.ok(read('../App/DuckApp.swift').includes("sessions.retryPending()"), "sessions.retryPending()")
  assert.ok(read(app + 'MainActivity.kt').includes("retryPending()"), "retryPending()")
  assert.ok(read('../App/Screens/LiveRoom.swift').includes("Try again before the room closes or you may lose the delete key."), "Try again before the room closes or you may lose the delete key.")
  assert.ok(read(app + 'screens/OnlineCoachPages.kt').includes("Try again before the room closes or you may lose the delete key."), "Try again before the room closes or you may lose the delete key.")
})

test('iPhone checks a digit mismatch with the same question as Leave room', () => {
  const page = read('../App/Screens/NearbyRoom.swift')
  assert.ok(page.includes('RoomDigits(digits: digits, match: player.sameDigits) { leaving = true }'))
  assert.equal(page.match(/\.confirmLeave\(player, seat: seat,/g)?.length, 2)
})

test('iPhone checks storage before opening either invitation', () => {
  const page = read('../App/Screens/LiveRoom.swift')
  assert.ok(page.includes('guard line.offer(place.seat) else { return }\n            sending = link'))
  assert.ok(page.includes('if selected != key, let place, !line.offer(place.seat) { return }'))
  assert.ok(page.includes('SaveNotice(saved: game.saved)'))
})

test('Android checks storage before opening either invitation', () => {
  const page = read(app + 'screens/OnlineCoachPages.kt')
  assert.ok(page.includes('ShareSeat(link, "Share seat $number") { coach.offer(number) }'))
  assert.ok(page.includes('if (selected != number && !coach.offer(number)) return@QuietButton'))
  assert.ok(read(app + 'screens/NearbyPages.kt').includes('if (!onShare()) return@QuietButton'))
  assert.ok(page.includes('page == null && coach.saveFailed'))
})

test('Android starts a new dictation field for each round and scene', () => {
  const page = read(app + 'screens/OnlineCoachPages.kt')
  assert.ok(page.includes('key(page.roundId, page.scene.id) {\n            CoachSentence('))
  assert.ok(read(app + 'screens/CoachSentence.kt').includes('if (mic !== recognizer) return'))
})

test('iPhone names both four-room limits', () => {
  assert.ok(read(kit + 'RoomSite.swift').includes('drawings for up to four rooms and waiting arrows for up to four rooms'))
})

test('Android shows the nearby save fault on both final cards', () => {
  const player = read(app + 'screens/NearbyPages.kt')
  const card = player.slice(player.indexOf('view.card?.let { card ->', player.indexOf('internal fun PlayerScreen')))
  assert.ok(card.includes('mine, fault = view.fault'))
  assert.ok(card.includes('view.fault?.let { Text(it, style = Type.strong) }'))
  assert.ok(read(app + 'screens/LastPages.kt').includes('fault?.let { Text(it, style = Type.strong) }'))
})

test('iPhone keeps the nearby fault above the card', () => {
  const page = read('../App/Screens/NearbyRoom.swift')
  assert.ok(page.includes('if let fault = player?.state.fault'))
  assert.ok(page.includes('.environment(\\.nearbyBar, NearbyBar(player: player))'))
  assert.ok(page.includes('CardPage(nearby:'))
  assert.ok(read('../App/Look.swift').includes('nearbyBar.foregroundStyle'))
})

for (const [phone, screen, number] of [
  ['iPhone', '../App/Screens/LiveRoom.swift', '\\(number)'],
  ['Android', app + 'screens/OnlineCoachPages.kt', '$number'],
]) {
  test(phone + ' asks before replacing a seat invite', () => {
    const page = read(screen)
    for (const label of ['New code', 'Make a new code for seat ' + number + '? The old phone leaves the seat.',
      'Make a new code', 'Keep it']) {
      assert.ok(page.includes('"' + label + '"'), label)
    }
  })
}

test('iPhone waits for the QR before scrolling to the selected seat', () => {
  const page = read('../App/Screens/LiveRoom.swift')
  for (const key of ['opened', 'selected']) assert.ok(page.includes('opened: line.busy ? nil : ' + key))
})

for (const [phone, screen] of [
  ['iPhone', '../App/Screens/LiveRoom.swift'],
  ['Android', app + 'screens/OnlineCoachPages.kt'],
]) {
  test(phone + ' names the pending seat and reads the current invite aloud', () => {
    const page = read(screen)
    assert.ok(page.includes('pendingCode') && page.includes('"Sending"'))
    assert.ok(page.includes('spokenCode') && page.includes('SeatCode('))
    assert.ok(!page.includes('ticket?.notes.choices') && !page.includes('ticket?.choices'))
  })
}

// iOS answers these questions on a background thread. A closure written inside a main actor type stops the app there.
test('iPhone takes every permission answer outside the main actor', () => {
  const files = ['App', 'App/Screens'].flatMap(folder => readdirSync(new URL(`../${folder}/`, import.meta.url))
    .filter(name => name.endsWith('.swift')).map(name => `../${folder}/${name}`))
  const asks = files.flatMap(file => read(file).split(/^(?=.*\bfunc )/m).filter(part => /\.request(Authorization|Access|RecordPermission)[^\n]*\{/.test(part.replace(/if await [^\n]*/g, ''))))
  assert.ok(asks.length > 0)
  for (const part of asks) assert.match(part, /^\s*nonisolated /)
})

// The measurement mode switches off the voice processing, and a real iPhone then wrote nothing for a quiet voice.
test('the phones listen for the words of the game', () => {
  const speech = read('../App/SaySentence.swift'), android = read(app + 'screens/CoachSentence.kt')
  assert.ok(!speech.includes('.measurement'))
  assert.ok(speech.includes('request.contextualStrings = Sentences.gameWords'))
  assert.ok(android.includes('RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(gameWords)'))
  const list = (source, name) => source.split(name)[1].split(/[\])]/)[0].match(/"[^"]+"/g)
  const iphone = list(read(kit + 'Words.swift'), 'gameWords = [')
  assert.deepEqual(iphone, list(read(app + 'ExtraRules.kt'), 'gameWords = listOf('))
  // Apple takes at most 100 phrases.
  assert.ok(iphone.includes('"turret"') && iphone.length <= 100 && new Set(iphone).size === iphone.length)
})
