package com.stephensookra.isaidduck

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import androidx.core.content.edit

private fun Context.cardPrefs() = getSharedPreferences("last-card", Context.MODE_PRIVATE)

internal fun saveWidgetLine(context: Context, line: String?) {
    context.cardPrefs().edit { putString("line", line) }
    val manager = context.getSystemService(AppWidgetManager::class.java) ?: return
    val ids = manager.getAppWidgetIds(ComponentName(context, LastCardWidget::class.java))
    if (ids.isNotEmpty()) LastCardWidget().onUpdate(context, manager, ids)
}

class LastCardWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val line = context.cardPrefs().getString("line", null).orEmpty()
        val views = RemoteViews(context.packageName, R.layout.last_card)
        views.setTextViewText(R.id.last_line, line)
        appWidgetManager.updateAppWidget(appWidgetIds, views)
    }
}
