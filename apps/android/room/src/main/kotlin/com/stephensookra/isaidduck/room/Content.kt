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

@Serializable
private class Openings(val madeUp: Boolean, val pairs: List<Pair>) {
    @Serializable
    class Pair(val rounds: List<String>, val how: String, val why: String, val words: String? = null, val place: String? = null)
}

data class Opening(
    val first: String, val words: String, val why: String, val place: String?, val goal: Goal,
    val team: String, val ability: String, val early: Count,
) {
    val label get() = place ?: team
}

/** A room sees one map. The original bundle also knows which other maps can start a room. */
class Content private constructor(
    override val world: World, val habits: List<Habit>, val scenes: List<SceneRecord>,
    override val places: Map<String, List<Place>>, override val constants: Constants,
    private val openings: Openings, val sceneFile: String, practiceCount: Int = scenes.size,
) : Floor {
    private val byScene = scenes.take(practiceCount).associate { record ->
        val id = record.scene.id
        val pair = openings.pairs.single { id in it.rounds }
        require(pair.rounds.size == 2 && record.similarId in pair.rounds && pair.why.isNotBlank())
        require(pair.place == null || places.getValue(id).any { it.name == pair.place })
        val goal = when (pair.how) {
            "clear-with-ability" -> Goal.OneClears
            "go-around" -> Goal.GoAround
            "ignore" -> Goal.Ignore
            else -> error("Unknown opening for $id")
        }
        val h = habit(record.habitId)
        id to Opening(pair.rounds.first(), pair.words ?: Sentences.firstWords(h.ability), pair.why, pair.place, goal, h.team, h.ability, h.early)
    }

    fun opening(id: String) = byScene.getValue(id)

    fun choices(played: Set<String> = emptySet(), after: SceneRecord? = null) = scenes
        .filter { it.scene.id !in played }
        .sortedByDescending { it.scene.id == after?.similarId }
        .distinctBy { opening(it.scene.id).first }

    private var extra = emptyList<Content>()
    val examples get() = listOf(this) + extra
    val mapName get() = world.name.replaceFirstChar { it.titlecase() }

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
        require(world.madeUp && world.size.w in 1.0..1000.0 && world.size.h in 1.0..1000.0)
        require(world.walls.size <= 256 && world.walls.all { wall -> wall.size in 3..512 && wall.all { it in world } })
        require(world.places.size in 1..256 && world.places.distinctBy { it.name }.size == world.places.size)
        require(scenes.isNotEmpty() && scenes.size == places.size && scenes.distinctBy { it.scene.id }.size == scenes.size)
        for (round in scenes) {
            val scene = round.scene
            require(scene.madeUp && scene.map == world.name)
            require(scene.players.size <= 10 && scene.players.mapNotNull { it.seat } == Seat.all)
            require(scene.players.all { it.at in world && it.ours == (it.seat != null) })
            require(round.entryAt > 0 && round.entryAt < round.roundEndsAt && round.roundEndsAt <= 600.0)
            // A released round can stand alone. Only practice needs a pair.
            if (scene.id in byScene) {
                val pair = record(round.similarId)
                require(pair !== round && pair.similarId == scene.id && pair.habitId == round.habitId)
            }
            val h = habit(round.habitId)
            require(h.map == world.name && h.spot == round.spot && h.spotLevel == round.spotLevel)
            require(round.spot.size in 3..512 && round.spot.all { it in world })
            val walks = places.getValue(scene.id)
            require(walks.size == world.places.size && walks.distinctBy { it.name }.size == walks.size)
            for (place in walks) {
                require((place.level ?: 0) in 0..10)
                require(world.places.any { it.name == place.name && it.at == place.at && it.level == place.level })
                for (seat in Seat.all) {
                    val path = place.routeFrom.getValue(seat)
                    require(path.size in 1..512 && path.first() == scene.dot(seat) && path.last() == place.at)
                    require(path.all { it in world } && path.zipWithNext().none { [a, b] -> world.blocks(a, b) })
                }
            }
        }
    }

    @Serializable
    private class Released(
        val madeUp: Boolean, val habits: List<Habit>, val scenes: List<SceneRecord>, val places: Map<String, List<Place>>,
    )

    internal fun withRecordings(data: String): Content {
        val file = json.decodeFromString<Released>(data)
        require(file.madeUp && file.places.keys.none { it in places })
        if (file.scenes.isEmpty()) return this
        return Content(world, habits + file.habits, scenes + file.scenes, places + file.places,
            constants, openings, sceneFile, practiceCount = scenes.size)
    }

    private fun additional(file: (String) -> String): List<Content> {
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
        val roof = Content(floor, listOf(h), pair.scenes, pair.places, constants, openings, "season/rooftops.json")
        require(roof.entry() == next)
        val court = runCatching {
            val rounds = json.decodeFromString<List<SceneRecord>>(file("season/scenes.json"))
            val walks = json.decodeFromString<Map<String, List<Place>>>(file("season/places.json"))
            val first = rounds.first()
            val map = maps.maps.single { it.name == first.scene.map }
            require(map.name != next.map && map.name != world.name && walks.keys.none { it in places || it in roof.places })
            val turret = season.habits.single { it.id == first.habitId }
            val names = walks.getValue(first.scene.id).map { it.copy(routeFrom = emptyMap()) }
            Content(map.copy(places = names, maxPoints = constants.maxPoints), listOf(turret), rounds, walks,
                constants, openings, "season/scenes.json")
        }.getOrNull()
        return listOfNotNull(roof, court)
    }

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        fun read(file: (String) -> String): Content {
            val world = json.decodeFromString<World>(file("world.json"))
            val season = json.decodeFromString<Season>(file("habits.json"))
            val scenes = json.decodeFromString<List<SceneRecord>>(file("scenes.json"))
            val places = json.decodeFromString<Map<String, List<Place>>>(file("places.json"))
            val flags = mapOf("world.json" to world.madeUp, "habits.json" to season.madeUp, "scenes.json" to scenes.all { it.scene.madeUp })
            for ([name, madeUp] in flags) require(madeUp) { "$name does not say it is made up" }
            val constants = json.decodeFromString<Constants>(file("constants.json"))
            val openings = json.decodeFromString<Openings>(file("openings.json"))
            require(openings.madeUp)
            val first = Content(world.copy(maxPoints = constants.maxPoints), season.habits, scenes, places, constants, openings, "scenes.json")
            // Missing or damaged extra files leave the original practice available.
            first.extra = runCatching { first.additional(file) }.getOrDefault(emptyList())
            return first
        }
    }
}
