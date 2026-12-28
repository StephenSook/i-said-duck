package com.stephensookra.isaidduck.room

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
internal class PracticeIndex(val madeUp: Boolean, val examples: List<Entry>) {
    @Serializable
    data class Entry(
        val map: String, val team: String, val habitId: String, val words: String, val rounds: List<String>,
        val early: Count, val later: Count, val others: Count,
    )
}

/** A room sees one map. The original bundle also knows which other maps can start a room. */
class Content private constructor(
    val world: World, val habits: List<Habit>, val scenes: List<SceneRecord>, val places: Map<String, List<Place>>, val constants: Constants,
) {
    private var extra = emptyList<Content>()
    val examples get() = listOf(this) + extra
    val introduction get() = "${habit(scenes.first().habitId).team} on ${world.name.replaceFirstChar { it.titlecase() }}."

    @Serializable
    private class Season(val madeUp: Boolean = false, val habits: List<Habit>)

    @Serializable
    private class Maps(val madeUp: Boolean, val maps: List<World>)

    @Serializable
    private class Rounds(val madeUp: Boolean, val scenes: List<SceneRecord>, val places: Map<String, List<Place>>)

    internal fun record(id: String) = scenes.first { it.scene.id == id }
    internal fun habit(id: String) = habits.first { it.id == id }
    internal fun limits(record: SceneRecord) = Limits(constants, record.roundEndsAt)

    internal fun entry(): PracticeIndex.Entry {
        val h = habit(scenes.first().habitId)
        return PracticeIndex.Entry(world.name, h.team, h.id, Sentences.firstWords(h.ability), scenes.map { it.scene.id }, h.early, h.later, h.others)
    }

    init {
        require(world.madeUp && world.size.w > 0 && world.size.h > 0)
        require(world.walls.all { wall -> wall.size >= 3 && wall.all { it in world } })
        require(world.places.isNotEmpty() && world.places.distinctBy { it.name }.size == world.places.size)
        require(scenes.isNotEmpty() && scenes.size == places.size && scenes.distinctBy { it.scene.id }.size == scenes.size)
        for (round in scenes) {
            val scene = round.scene
            require(scene.madeUp && scene.map == world.name)
            require(scene.players.mapNotNull { it.seat } == Seat.all)
            require(scene.players.all { it.at in world && it.ours == (it.seat != null) })
            require(round.entryAt > 0 && round.entryAt < round.roundEndsAt)
            val pair = record(round.similarId)
            require(pair !== round && pair.similarId == scene.id && pair.habitId == round.habitId)
            val h = habit(round.habitId)
            require(h.map == world.name && h.spot == round.spot && h.spotLevel == round.spotLevel)
            require(round.spot.size >= 3 && round.spot.all { it in world })
            val walks = places.getValue(scene.id)
            require(walks.size == world.places.size && walks.distinctBy { it.name }.size == walks.size)
            for (place in walks) {
                require(world.places.any { it.name == place.name && it.at == place.at && it.level == place.level })
                for (seat in Seat.all) {
                    val path = place.routeFrom.getValue(seat)
                    require(path.first() == scene.dot(seat) && path.last() == place.at)
                    require(path.all { it in world } && path.zipWithNext().none { (a, b) -> world.blocks(a, b) })
                }
            }
        }
    }

    private fun additional(file: (String) -> String): Content {
        val index = json.decodeFromString<PracticeIndex>(file("practices.json"))
        require(index.madeUp && index.examples.size == 2 && index.examples.first() == entry())
        val next = index.examples.last()
        require(next.map != world.name && next.rounds.none { it in places })
        val maps = json.decodeFromString<Maps>(file("maps.json"))
        val season = json.decodeFromString<Season>(file("season/habits.json"))
        val pair = json.decodeFromString<Rounds>(file("season/rooftops.json"))
        require(maps.madeUp && season.madeUp && pair.madeUp)
        val floor = maps.maps.single { it.name == next.map }.copy(maxPoints = constants.maxPoints)
        val h = season.habits.single { it.id == next.habitId }
        return Content(floor, listOf(h), pair.scenes, pair.places, constants).also { require(it.entry() == next) }
    }

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        fun read(file: (String) -> String): Content {
            val world = json.decodeFromString<World>(file("world.json"))
            val season = json.decodeFromString<Season>(file("habits.json"))
            val scenes = json.decodeFromString<List<SceneRecord>>(file("scenes.json"))
            val places = json.decodeFromString<Map<String, List<Place>>>(file("places.json"))
            val flags = mapOf("world.json" to world.madeUp, "habits.json" to season.madeUp, "scenes.json" to scenes.all { it.scene.madeUp })
            for ((name, madeUp) in flags) require(madeUp) { "$name does not say it is made up" }
            val constants = json.decodeFromString<Constants>(file("constants.json"))
            val first = Content(world.copy(maxPoints = constants.maxPoints), season.habits, scenes, places, constants)
            // Missing or damaged extra files leave the original practice available.
            first.extra = listOfNotNull(runCatching { first.additional(file) }.getOrNull())
            return first
        }
    }
}
