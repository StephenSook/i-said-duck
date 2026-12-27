package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Everything the app shows. It is read from the website's own made-up files, never typed again here. */
class Content private constructor(
    val world: World, val habits: List<Habit>, val scenes: List<SceneRecord>, val places: Map<String, List<Place>>, val constants: Constants,
) {
    @Serializable
    private class Season(val madeUp: Boolean = false, val habits: List<Habit>)

    internal fun record(id: String) = scenes.first { it.scene.id == id }
    internal fun habit(id: String) = habits.first { it.id == id }
    internal fun limits(record: SceneRecord) = Limits(constants, record.roundEndsAt)

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        /** `file` gives the text of one shared file. A file that does not say it is made up is never shown. */
        fun read(file: (String) -> String): Content {
            val world = json.decodeFromString<World>(file("world.json"))
            val season = json.decodeFromString<Season>(file("habits.json"))
            val scenes = json.decodeFromString<List<SceneRecord>>(file("scenes.json"))
            val places = json.decodeFromString<Map<String, List<Place>>>(file("places.json"))
            val flags = mapOf("world.json" to world.madeUp, "habits.json" to season.madeUp, "scenes.json" to scenes.all { it.scene.madeUp })
            for ((name, madeUp) in flags) require(madeUp) { "$name does not say it is made up" }

            require(scenes.isNotEmpty()) { "scenes.json has no round" }
            for (record in scenes) {
                val id = record.scene.id
                require(record.scene.players.mapNotNull { it.seat } == Seat.all) { "$id does not have five seats" }
                require(record.similarId != id && scenes.any { it.scene.id == record.similarId }) { "$id has no similar round" }
                require(season.habits.any { it.id == record.habitId }) { "$id has no habit" }
                require(places[id].orEmpty().isNotEmpty() && places.getValue(id).all { it.routeFrom.keys.containsAll(Seat.all) }) { "$id has no places" }
            }
            val constants = json.decodeFromString<Constants>(file("constants.json"))
            return Content(world.copy(maxPoints = constants.maxPoints), season.habits, scenes, places, constants)
        }
    }
}
