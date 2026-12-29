package com.stephensookra.isaidduck.room.live

import com.stephensookra.isaidduck.room.*
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlinx.serialization.json.*

fun interface SeasonHttp {
    fun get(url: String, remainingMillis: Long): SeasonResponse
}

data class SeasonResponse(
    val status: Int, val version: String?, val contentType: String?, val length: Long, val body: InputStream,
)

const val SEASON_TIMEOUT_MS = 8000L
private const val LIMIT = 2_000_000
private val folder = Regex("/solo/([A-Za-z0-9_-]{1,64})/")
private val jsonType = Regex("""application/json(?:\s*;\s*charset=utf-8)?""", RegexOption.IGNORE_CASE)

fun readFloor(
    invite: Invite, scene: PublicScene, constants: Constants, http: SeasonHttp,
    now: () -> Long = { System.nanoTime() / 1_000_000 },
): Floor {
    val start = now()
    fun remaining() = (SEASON_TIMEOUT_MS - (now() - start)).also { require(it > 0) }
    fun read(path: String, version: String? = null): String {
        val response = http.get(invite.origin + path, remaining())
        return response.body.use { input ->
            require(response.status == 200 && response.length <= LIMIT)
            require(jsonType.matches(response.contentType.orEmpty()))
            require(version == null || response.version == version)
            val bytes = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                remaining()
                val count = input.read(buffer, 0, minOf(buffer.size, LIMIT + 1 - bytes.size()))
                if (count == -1) break
                require(count > 0 && bytes.size() + count <= LIMIT)
                bytes.write(buffer, 0, count)
            }
            bytes.toByteArray().decodeToString(throwOnInvalidSequence = true)
        }
    }

    // The server says where the maps of this room are. No address means that it has none for us.
    val address = Json.parseToJsonElement(read("/solo/now?room=${invite.room}")).jsonObject.getValue("address").jsonPrimitive
    require(address.isString)
    val version = requireNotNull(folder.matchEntire(address.content)).groupValues[1]
    fun file(name: String) = Json.parseToJsonElement(read("/solo/$version/$name.json", version)).jsonObject
    val maps = file("maps")
    val world = file("world")
    val routes = file("places")
    val floor = selectFloor(scene, constants, maps, world, routes)
    remaining()
    return floor
}

private class RoomFloor(
    override val world: World, override val constants: Constants, override val places: Map<String, List<Place>>,
) : Floor

private fun JsonObject.keysExactly(vararg names: String) = require(keys == names.toSet())

private fun JsonObject.flag(): Boolean {
    val flag = getValue("madeUp").jsonPrimitive
    require(!flag.isString)
    return flag.boolean
}

private fun JsonObject.name(key: String = "name"): String {
    val value = getValue(key).jsonPrimitive
    val text = value.content
    require(value.isString && text.isNotBlank() && text == text.trim() && text.length <= 256)
    require(text.none { it.isISOControl() })
    return text
}

private fun JsonObject.number(key: String): Double {
    val value = getValue(key).jsonPrimitive
    require(!value.isString)
    return value.double.also { require(it in 0.0..1000.0) }
}

private fun JsonElement.point(): Point = with(jsonObject) {
    keysExactly("x", "y")
    Point(number("x"), number("y"))
}

private fun JsonElement.place(walk: Boolean): Place = with(jsonObject) {
    val raw = getValue("level").jsonPrimitive
    val level = raw.double
    // The website allows level 10 in the season file. An arrow may not end there.
    require(!raw.isString && level in -9.0..10.0 && level % 1 == 0.0)
    val paths = if (walk) {
        keysExactly("name", "at", "level", "routeFrom")
        val routes = getValue("routeFrom").jsonObject
        require(routes.size == Seat.all.size)
        Seat.all.associateWith { seat ->
            val path = routes.getValue(seat.number.toString()).jsonArray
            require(path.size in 1..512)
            path.map { it.point() }
        }
    } else {
        keysExactly("name", "at", "level")
        emptyMap()
    }
    Place(name(), getValue("at").point(), paths, level.toInt())
}

private fun JsonElement.places(walk: Boolean): List<Place> {
    require(jsonArray.size in 1..256)
    val list = jsonArray.map { it.place(walk) }
    require(list.distinctBy { it.name }.size == list.size)
    return list
}

private fun JsonObject.floor(madeUp: Boolean, maxPoints: Int): World {
    require(keys - "starts" == setOf("madeUp", "name", "size", "walls", "places"))
    require(flag() == madeUp)
    val size = getValue("size").jsonObject
    size.keysExactly("w", "h")
    val w = size.number("w")
    val h = size.number("h")
    require(w > 0 && h > 0 && w % 1 == 0.0 && h % 1 == 0.0)
    val walls = getValue("walls").jsonArray
    require(walls.size <= 256)
    val polygons = walls.map { wall ->
        require(wall.jsonArray.size in 3..512)
        wall.jsonArray.map { it.point() }
    }
    val world = World(madeUp, name(), World.Size(w, h), polygons, getValue("places").places(false), maxPoints)
    require(world.places.all { it.at in world } && polygons.all { wall -> wall.all { it in world } })
    get("starts")?.jsonObject?.let { starts ->
        starts.keysExactly("attack", "defence")
        require(starts.values.all { it.point() in world })
    }
    return world
}

private fun selectFloor(scene: PublicScene, constants: Constants, maps: JsonObject, main: JsonObject, routes: JsonObject): Floor {
    require(maps.keys.all { it in setOf("madeUp", "maps", "note", "examples") })
    if ("note" in maps) maps.name("note")
    if ("examples" in maps) require(maps.getValue("examples").jsonArray.size in 2..256)
    routes.keysExactly("madeUp", "places")
    require(maps.flag() == scene.madeUp && routes.flag() == scene.madeUp)
    val other = maps.getValue("maps").jsonArray.map { it.jsonObject }
    val floors = (listOf(main) + other).map { it.floor(scene.madeUp, constants.maxPoints) }
    require(floors.distinctBy { it.name }.size == floors.size)
    val world = floors.single { it.name == scene.map }
    require(scene.players.all { it.at in world })
    val byScene = routes.getValue("places").jsonObject
    var stored = emptyMap<String, List<Place>>()
    for ([id, value] in byScene) {
        require(id.isNotBlank() && id.length <= 256)
        val walks = value.places(true)
        if (id != scene.id) continue
        require(walks.size == world.places.size)
        for (place in walks) {
            require(place.copy(routeFrom = emptyMap()) in world.places)
            for (path in place.routeFrom.values) {
                require(path.last() == place.at && path.all { it in world })
                require(path.zipWithNext().none { [a, b] -> world.blocks(a, b) })
            }
        }
        stored = mapOf(id to walks.sortedBy { it.name })
    }
    return RoomFloor(world, constants, stored)
}
