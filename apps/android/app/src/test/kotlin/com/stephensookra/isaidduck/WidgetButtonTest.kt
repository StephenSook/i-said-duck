package com.stephensookra.isaidduck

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class WidgetButtonTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val manager = AppWidgetManager.getInstance(context)
    private val id = 7

    @Before fun putItOnTheHomeScreen() {
        shadowOf(manager).addBoundWidget(id, AppWidgetProviderInfo().apply {
            provider = ComponentName(context, LastCardWidget::class.java)
            initialLayout = R.layout.last_card
        })
        LastCardWidget().onUpdate(context, manager, intArrayOf(id))
    }

    private fun tap(): Intent {
        assertTrue(shadowOf(manager).getViewFor(id).findViewById<View>(R.id.practice_round).performClick())
        return shadowOf(context as android.app.Application).nextStartedActivity
    }

    @Test fun everyTapStartsARoundButNoTapCountsTwice() {
        val first = tap()
        assertTrue(takeWidgetPractice(context, first))
        // Android can hand the same intent over again when it makes the screen again.
        assertFalse(takeWidgetPractice(context, first))
        assertTrue(takeWidgetPractice(context, tap()))
    }

    @Test fun anotherAppCannotGuessTheTap() {
        val forged = Intent(context, MainActivity::class.java).setAction("$WIDGET_PRACTICE_ACTION.guess")
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
        assertFalse(takeWidgetPractice(context, forged))
        assertTrue(takeWidgetPractice(context, tap()))
    }

    @Test fun theLineComesBeforeTheButton() {
        saveWidgetLine(context, "Seat 2 has the job.")
        val root = shadowOf(manager).getViewFor(id) as android.view.ViewGroup
        val children = (0 until root.childCount).map(root::getChildAt)
        assertEquals("Seat 2 has the job.", root.findViewById<TextView>(R.id.last_line).text.toString())
        assertTrue(children.indexOfFirst { it.id == R.id.last_line } < children.indexOfFirst { it.id == R.id.practice_round })
    }
}
