package com.stephensookra.isaidduck

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.edit
import java.util.UUID

private fun Context.cardPrefs() = getSharedPreferences("last-card", Context.MODE_PRIVATE)

internal fun saveWidgetLine(context: Context, line: String?) {
    context.cardPrefs().edit { putString("line", line) }
    val manager = context.getSystemService(AppWidgetManager::class.java) ?: return
    val ids = manager.getAppWidgetIds(ComponentName(context, LastCardWidget::class.java))
    if (ids.isNotEmpty()) LastCardWidget().onUpdate(context, manager, ids)
}

internal fun takeWidgetPractice(context: Context, intent: Intent): Boolean {
    val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    val component = ComponentName(context, MainActivity::class.java)
    val provider = ComponentName(context, LastCardWidget::class.java)
    if (id == AppWidgetManager.INVALID_APPWIDGET_ID || intent.component != component) return false
    val manager = context.getSystemService(AppWidgetManager::class.java) ?: return false
    if (manager.getAppWidgetInfo(id)?.provider != provider) return false
    val prefs = context.cardPrefs()
    val key = "practice-$id"
    val action = intent.action ?: return false
    if (!widgetPracticeTap(action, prefs.getString(key, null))) return false
    PendingIntent.getActivity(context, id,
        Intent(context, MainActivity::class.java).setAction(action).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_NO_CREATE) ?: return false
    // This tap is used up. The button gets a new one.
    LastCardWidget().onUpdate(context, manager, intArrayOf(id))
    return true
}

class LastCardWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val line = context.cardPrefs().getString("line", null).orEmpty()
        for (id in appWidgetIds) {
            val views = RemoteViews(context.packageName, R.layout.last_card)
            views.setTextViewText(R.id.last_line, line)
            val prefs = context.cardPrefs()
            val key = "practice-$id"
            if (fitsPracticeAction(context, appWidgetManager.getAppWidgetOptions(id))) {
                val token = UUID.randomUUID().toString()
                prefs.edit { putString(key, token) }
                val intent = Intent(context, MainActivity::class.java)
                    .setAction("$WIDGET_PRACTICE_ACTION.$token")
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
                val click = PendingIntent.getActivity(context, id, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                views.setOnClickPendingIntent(R.id.practice_round, click)
                views.setViewVisibility(R.id.practice_round, View.VISIBLE)
            } else {
                prefs.edit { remove(key) }
                views.setViewVisibility(R.id.practice_round, View.GONE)
            }
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) {
        onUpdate(context, appWidgetManager, intArrayOf(appWidgetId))
    }
}

private fun fitsPracticeAction(context: Context, options: Bundle): Boolean {
    val scale = context.resources.configuration.fontScale
    val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 140)
    val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
    return height >= 108 * scale + 32 && width >= 180 * scale
}
