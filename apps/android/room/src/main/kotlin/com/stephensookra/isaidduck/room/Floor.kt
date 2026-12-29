package com.stephensookra.isaidduck.room

/** A live floor can draw and read arrows, but cannot start a practice or a nearby room. */
interface Floor {
    val world: World
    val places: Map<String, List<Place>>
    val constants: Constants
}

fun Floor.fits(scene: PublicScene) = world.name == scene.map && world.madeUp == scene.madeUp

fun Floor.placesFor(scene: PublicScene, seat: Seat): List<Place> {
    require(fits(scene))
    val stored = places[scene.id]
    val sameStarts = !stored.isNullOrEmpty() && stored.all { place ->
        Seat.all.all { place.routeFrom[it]?.firstOrNull() == scene.dot(it) }
    }
    if (sameStarts) return requireNotNull(stored)
    val walks = world.walks(scene, seat)
    return if (this is Content) walks else walks.sortedBy { it.name }
}
