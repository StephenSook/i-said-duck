package com.stephensookra.isaidduck

import androidx.activity.ComponentActivity
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.stephensookra.isaidduck.core.SeatState
import com.stephensookra.isaidduck.nearby.*
import com.stephensookra.isaidduck.screens.CoachScreen
import com.stephensookra.isaidduck.screens.PlayerScreen
import com.stephensookra.isaidduck.screens.decodeCode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NearbyRoundTest : Hands<ComponentActivity>(ComponentActivity::class.java) {
    private class Store : RoomStorage {
        private var saved: SavedRoom? = null
        override fun read() = saved
        override fun save(invite: String, text: String, tool: ToolSetting?, packet: String?) { saved = SavedRoom(invite, text, tool, packet) }
        override fun clear() { saved = null }
    }

    private fun scan(seat: Int): String {
        val image = page.onNodeWithContentDescription("QR code for seat $seat")
            .performScrollTo().captureToImage().toPixelMap()
        val light = ByteArray(image.width * image.height) { i ->
            (image[i % image.width, i / image.width].red * 255).toInt().toByte()
        }
        return checkNotNull(decodeCode(light, image.width, image.height))
    }

    @Test fun coachAndFivePlayers() = play(5)
    @Test fun coachAndTwoPlayersOpenOneAtATime() = play(2)

    private fun play(size: Int) {
        val content = page.activity.bundled()
        val rounds = NearbyRounds(content, page.activity.shared("scenes.json"))
        val loop = TestLoop()
        val air = MemoryAir(loop, 128)
        var coach by mutableStateOf<DeskView?>(null)
        val states = mutableStateMapOf<Int, PlayerView>()
        var showing by mutableIntStateOf(0)
        val desk = CoachDesk(loop, air.coach) { coach = it }
        val phones = (1..size).associateWith { seat ->
            PlayerRoom(loop, air.player(), Store()) { states[seat] = it }
        }
        fun show(seat: Int) = page.runOnIdle {
            loop.advance()
            showing = seat
        }
        try {
            page.setContent {
                Look {
                    val holder = rememberSaveableStateHolder()
                    val seat = showing
                    holder.SaveableStateProvider(seat) {
                        if (seat == 0) CoachScreen(rounds, checkNotNull(coach), { action -> action(desk) }, {})
                        else PlayerScreen(rounds, states.getValue(seat), { action -> action(phones.getValue(seat)) }, {})
                    }
                }
            }
            for ((seat, phone) in phones) {
                sees("Seat $seat")
                doesNotSee("isaidduck-nearby:")
                checkButtons()
                val code = scan(seat)
                assertTrue(code == desk.state.codes[seat - 1])
                page.runOnIdle {
                    phone.join(code)
                    loop.advance()
                }
                if (seat < size) press("Next seat")
            }
            sees("$size phones are in.")
            press("Everyone is in")
            show(0)
            sees("Read these out loud. Each player checks them.")
            press("They all match")
            if (size == 2) sees("With fewer than three players, each player opens their own arrow.")
            press("Start the round")
            for (seat in 1..size) {
                show(seat)
                sees(ROOM_NOTICE)
                doesNotSee("Lock my arrow")
                press("They match")
                if (seat == 1) drag() else press("Stay here")
                press("Lock my arrow")
                sees("One question, then it locks")
                doesNotSee("Locked in")
                assertTrue(!phones.getValue(seat).state.room!!.locked)
                if (seat == 1) {
                    press("Back to my arrow")
                    press("Lock my arrow")
                    press("Lock without a reason")
                } else {
                    press("clear")
                    press("I chose this")
                }
                sees("Locked in")
                show(0)
                if (seat < size) {
                    sees("$seat of $size locked")
                    doesNotSee("I chose this")
                }
            }
            if (size == 2) {
                for (seat in 1..size) {
                    show(seat)
                    assertEquals(DeskPhase.OPENING, desk.state.phase)
                    sees("Fewer than three phones signed.")
                    doesNotSee("Play it back")
                    press("Open mine now")
                    press("Open my arrow")
                    show(0)
                }
            }
            assertEquals(setOf(rounds.first.scene.id), desk.state.played)
            val result = checkNotNull(desk.state.room)
            assertEquals(size, result.lockedCount)
            assertEquals(size, checkNotNull(result.seats).count { it == SeatState.ANSWERED })
            assertEquals((2..size).toSet(), result.reasons.map { it.seat }.toSet())
            val signed = checkNotNull(desk.state.roundJson)
            assertTrue(mayGiveVerdict(rounds.make(rounds.first, rounds.firstWords), signed))
            for (seat in 1..size) {
                show(seat)
                if (size == 2) doesNotSee("Pick up your phones")
                page.mainClock.advanceTimeBy(2200)
                sees(ROOM_NOTICE)
                sees("Play it back")
                sees("Replay time")
                sees("Seat 5")
                doesNotSee("Lock my arrow")
            }
            show(0)
            page.mainClock.advanceTimeBy(2200)
            press("Open table")
            sees("Table view")
            if (size == 2) sees("Seat 3: did not lock")
            press("Back to arrows")
            press("Finish")
            press("Leave this open on purpose.")
            press("Make the card")
            sees("Read this out loud.")
            sees("Copy for team chat")
            sees("Share this card")
            sees("Share as picture")
            doesNotSee("Show the six digits")
            show(1)
            sees("Still open: nobody has this job.")
            doesNotSee("Lock my arrow")
        } finally {
            page.runOnIdle {
                phones.values.forEach { it.leave() }
                desk.close()
            }
        }
    }
}
