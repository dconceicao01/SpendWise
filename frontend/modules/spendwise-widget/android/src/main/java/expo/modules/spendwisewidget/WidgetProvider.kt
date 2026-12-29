package expo.modules.spendwisewidget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import java.util.Calendar

class SmallWidgetProvider : WidgetProvider()

class WideWidgetProvider : WidgetProvider()

abstract class WidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    // Also runs after the phone restarts, which forgets the alarm.
    updateAll(context)
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_TOGGLE_HIDDEN -> {
        WidgetStore.toggleHidden(context)
        updateAll(context)
      }
      ACTION_NEW_DAY -> updateAll(context)
      else -> super.onReceive(context, intent)
    }
  }

  companion object {
    const val ACTION_TOGGLE_HIDDEN = "expo.modules.spendwisewidget.TOGGLE_HIDDEN"
    private const val ACTION_NEW_DAY = "expo.modules.spendwisewidget.NEW_DAY"
    private const val TEN_MINUTES = 10 * 60 * 1000L

    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context) ?: return
      var hasWidgets = false
      for ((provider, isWide) in listOf(
        SmallWidgetProvider::class.java to false,
        WideWidgetProvider::class.java to true
      )) {
        val ids = manager.getAppWidgetIds(ComponentName(context, provider))
        if (ids.isEmpty()) continue
        hasWidgets = true
        manager.updateAppWidget(ids, WidgetViews.create(context, isWide))
      }
      if (hasWidgets) scheduleNewDay(context)
    }

    /**
     * The amount per day changes at midnight, and so may the period. The alarm
     * does not wake the phone: it waits until the phone is used again.
     */
    private fun scheduleNewDay(context: Context) {
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
      val midnight = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR, 1)
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 1)
        set(Calendar.MILLISECOND, 0)
      }
      val intent = Intent(context, SmallWidgetProvider::class.java).setAction(ACTION_NEW_DAY)
      val pending = PendingIntent.getBroadcast(
        context,
        0,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      alarms.setWindow(AlarmManager.RTC, midnight.timeInMillis, TEN_MINUTES, pending)
    }
  }
}
