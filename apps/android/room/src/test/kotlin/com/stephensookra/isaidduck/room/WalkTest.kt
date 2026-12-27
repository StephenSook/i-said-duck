package com.stephensookra.isaidduck.room

import kotlinx.serialization.json.*
import kotlin.test.*

class WalkTest {
    @Test fun rebuildEveryStoredWalk() {
        assertEquals(madeUp.places.keys, madeUp.scenes.map { it.scene.id }.toSet())
        for ((scene) in madeUp.scenes) for (seat in Seat.all) {
            val stored = madeUp.places.getValue(scene.id)
            val rebuilt = madeUp.world.walks(scene, seat)
            assertEquals(stored.map { it.name }, rebuilt.map { it.name }, "${scene.id} $seat")
            for ((place, walk) in stored.zip(rebuilt)) {
                assertEquals(place.routeFrom.getValue(seat), walk.routeFrom.getValue(seat), "${scene.id} $seat ${place.name}")
            }
        }
    }

    @Test fun everyLiveSeatCanWalkToEveryPlace() {
        val json = Json { ignoreUnknownKeys = true }
        val data = json.parseToJsonElement(repo.resolve("server/rounds/made-up.json").readText()).jsonObject
        assertEquals(JsonPrimitive(true), data["madeUp"])
        val rounds = json.decodeFromJsonElement<List<SceneRecord>>(data.getValue("scenes"))
        assertEquals(2, rounds.size)
        val world = madeUp.world
        assertTrue(world.places.isNotEmpty())
        for ((scene) in rounds) for (seat in Seat.all) {
            assertTrue(scene.madeUp)
            assertFalse(scene.id in madeUp.places)
            val walks = world.walks(scene, seat)
            assertEquals(world.places.map { it.name }, walks.map { it.name }, "${scene.id} $seat")
            for (place in walks) {
                val path = place.routeFrom.getValue(seat)
                assertTrue(path.size >= 2)
                assertEquals(scene.dot(seat), path.first())
                assertEquals(place.at, path.last())
                for ((a, b) in path.zipWithNext()) assertFalse(world.blocks(a, b), "${scene.id} $seat ${place.name}")
            }
        }
    }
}
