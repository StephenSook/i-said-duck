package com.stephensookra.isaidduck.room

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// The part of contracts/src/types.ts that one practice round needs. 1 unit is 1 metre. x goes right, y goes down.

/** One of five. It is written as a plain number in every file. */
@JvmInline
@Serializable
value class Seat(val number: Int) {
    init {
        require(number in 1..5) { "There is no seat $number" }
    }

    companion object {
        val all = (1..5).map(::Seat)
    }
}

@Serializable
data class Point(val x: Double, val y: Double) {
    internal val inBounds get() = x in 0.0..1000.0 && y in 0.0..1000.0
}

/** Where on the path an ability is used, 0 to 1. */
@Serializable
data class Stamp(val ability: String, val at: Double)

/** `leaveAt` is in seconds after the freeze. `hold` means this player stays on their dot: one point, `leaveAt` 0. */
@Serializable
data class Draft(val path: List<Point>, val leaveAt: Double = 0.0, val stamp: Stamp? = null, val hold: Boolean = false, val endLevel: Int = 0)

fun stayOn(dot: Point, ability: String? = null, level: Int = 0) =
    Draft(listOf(dot), stamp = ability?.let { Stamp(it, 0.0) }, hold = true, endLevel = level)

@Serializable
data class Answer(val seat: Seat, val draft: Draft)

/** The answers a coach can say she would be happy with. */
@Serializable
enum class Goal(val say: String) {
    OneClears("One person clears it with an ability"),
    GoAround("Everyone goes around it"),
    Ignore("Nobody spends anything on it"),
}

@Serializable
data class Count(val hits: Int, val rounds: Int, val from: String, val to: String, val series: Int? = null) {
    init {
        require(rounds in 0..10_000_000 && hits in 0..rounds && (series ?: 0) in 0..rounds)
        require(from.length <= 10 && to.length <= 10)
    }
}

@Serializable
data class Habit(val id: String, val team: String, val ability: String, val early: Count, val later: Count, val others: Count, val state: State, val range: List<Double>? = null,
    val map: String? = null, val spot: List<Point> = emptyList(), val spotLevel: Int? = null,
    val boxes: List<Example> = emptyList(),
) {
    @Serializable
    data class Example(val hit: Boolean, val match: String, val date: String? = null, val opponent: String? = null, val roundNumber: Int? = null)

    init {
        require((spotLevel ?: 0) in -9..9 && (spot.isEmpty() || spot.size in 3..512 && spot.all { it.inBounds }))
        require(range == null || range.size == 2 && range.all { it in 0.0..1.0 })
    }

    @Serializable
    enum class State {
        @SerialName("alive") Alive,
        @SerialName("unclear") Unclear,
        @SerialName("dead") Dead,
    }
}

@Serializable
data class Place(val name: String, val at: Point, val routeFrom: Map<Seat, List<Point>> = emptyMap(), val level: Int? = null)

@Serializable
data class PublicScene(val id: String, val madeUp: Boolean = false, val players: List<Player>, val map: String? = null) {
    /** An enemy has no seat. */
    @Serializable
    data class Player(val seat: Seat?, val x: Double, val y: Double, val ours: Boolean? = null, val level: Int = 0) {
        val at get() = Point(x, y)
    }

    /** Every scene is checked for five seats when it is read, so a dot is always there. */
    fun dot(seat: Seat): Point = players.first { it.seat == seat }.at
}

@Serializable
data class SceneRecord(val scene: PublicScene, val habitId: String, val spot: List<Point>, val similarId: String, val entryAt: Double, val roundEndsAt: Double, val spotLevel: Int)

@Serializable
data class World(val madeUp: Boolean = false, val name: String, val size: Size, val walls: List<List<Point>>, val places: List<Place>, val maxPoints: Int = 600) {
    @Serializable
    data class Size(val w: Double, val h: Double)
}

@Serializable
data class Constants(
    val runSpeed: Double, val topSpeed: Double, val tolerance: Double, val openWindow: Double,
    val abilityReach: Double, val spotSlack: Double, val fingerWidth: Double,
    val shakes: Int, val seed: Int, val unsureAbove: Double,
    val minPath: Double, val maxPoints: Int, val maxCoordinate: Double, val scribble: Scribble, val samePlan: SamePlan,
) {
    @Serializable
    data class SamePlan(val metres: Double, val seconds: Double, val wayIn: Double)
    @Serializable
    data class Scribble(val turns: Double, val ratio: Double)
}
