package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import java.io.ByteArrayInputStream
import kotlinx.serialization.json.Json
import kotlin.test.*

class SeasonTest {
    private val origin = "https://duck.example:8443"
    private val ticket = requireNotNull(appInvite("$origin/play#${"a".repeat(22)}.${"b".repeat(22)}", origin))
    private val ask = "$origin/solo/now?room=${"a".repeat(22)}"
    private val scene = PublicScene("toy", true, Seat.all.map {
        PublicScene.Player(it, 2.0, it.number.toDouble())
    }, "Garden")
    private val floor = """{"madeUp":true,"name":"Garden","size":{"w":20,"h":15},
        "walls":[[{"x":7,"y":0},{"x":9,"y":0},{"x":9,"y":6},{"x":7,"y":6}]],
        "places":[{"name":"The shed","at":{"x":15,"y":3},"level":0}]}"""
    private val version = "Toy_1-X"
    private val answer = """{"address":"/solo/$version/"}"""
    private val files = mutableMapOf(
        "now" to answer,
        "world.json" to floor.replace("Garden", "Yard"),
        "maps.json" to """{"madeUp":true,"maps":[$floor]}""",
        "places.json" to """{"madeUp":true,"places":{}}""",
    )
    private val calls = mutableListOf<String>()
    private var clock = 0L
    private var firstType = "application/json"
    private var change: (SeasonResponse) -> SeasonResponse = { it }
    private val http = SeasonHttp { url, remaining ->
        calls.add(url)
        check(remaining in 1L..8000L)
        val name = url.substringAfterLast('/').substringBefore('?')
        val body = files.getValue(name).byteInputStream()
        if (name == "now") SeasonResponse(200, null, firstType, -1, body)
        else change(SeasonResponse(200, version, "application/json; charset=utf-8", -1, body))
    }

    private fun read(wanted: PublicScene = scene) = readFloor(ticket, wanted, madeUp.constants, http) { clock }
    private fun rejected() = assertFails { read() }

    @Test fun walksKeepTheLevelBelowGround() {
        files["maps.json"] = files.getValue("maps.json").replace("\"level\":0", "\"level\":-2")
        assertEquals(-2, read().placesFor(scene, Seat(3)).single().level)
    }

    @Test fun aTenthLevelOnAnotherFloorIsFine() {
        files["world.json"] = files.getValue("world.json").replace("\"level\":0", "\"level\":10")
        assertEquals("The shed", read().placesFor(scene, Seat(3)).single().name)
    }

    @Test fun bothFlagsAndBothFloorFilesUseOnlyTheCheckedOrigin() {
        assertTrue(madeUp.examples.none { it.world.name == scene.map })
        val ground = read()
        // The room's id, and never the seat code beside it.
        assertEquals(listOf(ask) + listOf("maps", "world", "places").map { "$origin/solo/$version/$it.json" }, calls)
        assertEquals("Garden", ground.world.name)
        assertTrue(ground.world.madeUp)
        val seat = Seat(3)
        val walk = ground.placesFor(scene, seat).single()
        assertEquals("The shed", walk.name)
        val path = walk.routeFrom.getValue(seat)
        assertTrue(path.size > 2)
        assertEquals(scene.dot(seat), path.first())
        assertEquals(walk.at, path.last())
        assertTrue(ground.world.blocks(path.first(), path.last()))
        assertFalse(path.zipWithNext().any { (a, b) -> ground.world.blocks(a, b) })
        assertNotNull(ground.drawingFault(Draft(listOf(path.first(), path.last())), path.first(), 60.0))
        assertNull(ground.drawingFault(Draft(path), path.first(), 60.0))
        assertEquals("Yard", read(scene.copy(map = "Yard")).world.name)
        assertFails { read(scene.copy(madeUp = false)) }
        files.replaceAll { _, text -> text.replace("true", "false") }
        assertFalse(read(scene.copy(madeUp = false)).world.madeUp)
        rejected()
    }

    @Test fun revealTableAndFinalCardUseTheSameNames() {
        val garden = read()
        val seat = Seat(3)
        val path = garden.placesFor(scene, seat).single().routeFrom.getValue(seat)
        val spot = listOf(Point(14.0, 2.0), Point(16.0, 2.0), Point(15.0, 4.0))
        val notes = LiveNotes("Watch the shed.", madeUp.habits.first().early, spot)
        val answer = LiveAnswer(seat, "toy", path, 0.0, null, 0)
        val reading = LiveShown.Reading(listOf(seat), emptyList(), true, listOf(true))
        val shown = LiveShown("toy", scene, notes, "Watch the shed.", listOf(answer), reading,
            emptyList(), listOf(LiveShown.Mark("ignore")), 5.0)
        val details = shown.details(garden)
        assertEquals("The shed", details.plans.single().place)
        assertEquals(Seat.all - seat, details.missing.toList())
        assertSame(garden.world, Table(garden, shown).world)
        val card = View.Finished("Watch the shed.", LastLine("Seat 3", "a drone", "now", "they move it"), null)
        val state = SeatState(seat = seat, view = card, finishedRound = shown)
        assertContains(assertNotNull(assertIs<View.Finished>(state.display(garden)).mine), "the shed")
    }

    @Test fun reuseWalksOnlyWhenEveryStartMatches() {
        val place = read().world.places.single()
        val paths = Seat.all.associateWith { seat ->
            listOf(scene.dot(seat), Point(3.0, 8.0), Point(14.0, 8.0), place.at)
        }
        fun store(routes: Map<Seat, List<Point>>) {
            val saved = Json.encodeToString(place.copy(routeFrom = routes))
            files["places.json"] = """{"madeUp":true,"places":{"toy":[$saved]}}"""
        }
        store(paths)
        val seat = Seat(3)
        val ground = read()
        assertEquals(paths, ground.placesFor(scene, seat).single().routeFrom)
        val moved = scene.copy(players = scene.players.map { if (it.seat == Seat(5)) it.copy(x = 3.0) else it })
        assertEquals(ground.world.walks(moved, seat), ground.placesFor(moved, seat))
        store(paths + (seat to listOf(scene.dot(seat), place.at)))
        rejected()
    }

    @Test fun refusesMissingOrForeignPinsBeforeAskingForFiles() {
        for (address in listOf("https://other.example/solo/a/", "//other.example/solo/a/", "/solo/../",
            "/solo/${"x".repeat(65)}/", "/solo/a/?q", "/solo/a/b/", "/solo//", "/solo/%2F/")) {
            calls.clear()
            files["now"] = answer.replace("/solo/$version/", address)
            rejected()
            assertEquals(listOf(ask), calls)
        }
        // Switched off, a page instead of an answer, and answers that are not what the server sends.
        for (text in listOf("""{"address":null}""", "<html></html>", "{}", """{"address":7}""", "[]")) {
            calls.clear()
            files["now"] = text
            rejected()
            assertEquals(listOf(ask), calls)
        }
        calls.clear()
        files["now"] = answer
        firstType = "text/html"
        rejected()
        assertEquals(listOf(ask), calls)
    }

    @Test fun allFilesMustMatchAndArriveWithinOneDeadline() {
        change = { it.copy(version = "other") }
        rejected()
        change = { it.copy(status = 302) }
        rejected()
        change = { it.copy(contentType = "text/json") }
        rejected()
        change = { it.copy(contentType = "application/json;charset=utf-16") }
        rejected()
        change = { it.copy(length = 2_000_001) }
        rejected()
        val stream = ByteArrayInputStream((files.getValue("maps.json") + " ".repeat(2_100_000)).toByteArray())
        change = { it.copy(body = stream) }
        rejected()
        assertTrue(stream.available() in 1..110_000)
        change = { clock += 3000; it }
        rejected()
        assertEquals(9000L, clock)
    }

    @Test fun badFloorsAndMixedFilesFailClosed() {
        assertFails { read(scene.copy(map = "Absent")) }
        val good = files.getValue("maps.json")
        for ((a, b) in listOf("20" to "0", "15" to "1e999", "20" to "\"20\"", "The shed" to " ",
            "Garden" to "Yard", "true" to "false", "true" to "\"true\"", "7" to "-1", "level" to "extra")) {
            files["maps.json"] = good.replace(a, b)
            rejected()
        }
        files["maps.json"] = good
        files["places.json"] = files.getValue("places.json").replace("true", "false")
        rejected()
    }

    @Test fun packedRoundsNeverLoadAndLateResultsCannotChangeTheNextRound() {
        val replies = mutableListOf<(Floor?) -> Unit>()
        var stopped = 0
        val maps = LiveMaps(madeUp, { _, done ->
            replies.add(done)
            val cancel: Cancel = { stopped++ }
            cancel
        }) {}
        val drawing = assertIs<View.Drawing>(assertIs<ServerMsg.Page>(serverMsg(fixture("view-drawing"))).view)
        fun turn(id: String, at: PublicScene) = drawing.copy(round = drawing.round.copy(id = id, scene = at))
        maps.show(View.Waiting)
        assertTrue(maps.temporary)
        assertFalse(maps.madeUp)
        for (example in madeUp.examples) {
            maps.show(turn("packed", example.scenes.first().scene))
            assertSame(example, maps.floor)
        }
        assertTrue(replies.isEmpty())
        assertFalse(maps.temporary)
        val first = turn("a", scene)
        maps.show(first)
        maps.show(first)
        assertTrue(maps.temporary)
        assertEquals(1, replies.size)
        assertEquals(MapStatus.Loading, maps.status)
        val garden = read()
        replies.single()(garden)
        assertSame(garden, maps.floor)
        assertTrue(maps.temporary)
        maps.show(turn("b", scene.copy(map = "Yard")))
        replies[1](read(scene.copy(map = "Yard")))
        assertEquals("Yard", maps.floor?.world?.name)
        maps.show(turn("c", scene))
        maps.show(turn("d", scene.copy(map = "Yard")))
        replies[2](garden)
        assertEquals(MapStatus.Loading, maps.status)
        replies[3](null)
        assertEquals(MapStatus.Failed, maps.status)
        assertTrue(maps.temporary)
        maps.retry()
        assertEquals(MapStatus.Loading, maps.status)
        maps.clear()
        replies[4](garden)
        assertNull(maps.floor)
        assertEquals(2, stopped)
    }
}
