package expo.modules.spendwisewidget

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONException
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Turns the content that the app wrote into what is on the home screen. */
internal object WidgetViews {
  private const val ADD_ADDRESS = "spendwise://widget/add"
  private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

  private class CategoryRow(val row: Int, val name: Int, val left: Int, val bar: Int, val overBar: Int)

  private val categoryRows = listOf(
    CategoryRow(
      R.id.spendwise_widget_category_1,
      R.id.spendwise_widget_category_name_1,
      R.id.spendwise_widget_category_left_1,
      R.id.spendwise_widget_category_bar_1,
      R.id.spendwise_widget_category_over_1
    ),
    CategoryRow(
      R.id.spendwise_widget_category_2,
      R.id.spendwise_widget_category_name_2,
      R.id.spendwise_widget_category_left_2,
      R.id.spendwise_widget_category_bar_2,
      R.id.spendwise_widget_category_over_2
    ),
    CategoryRow(
      R.id.spendwise_widget_category_3,
      R.id.spendwise_widget_category_name_3,
      R.id.spendwise_widget_category_left_3,
      R.id.spendwise_widget_category_bar_3,
      R.id.spendwise_widget_category_over_3
    )
  )

  fun create(context: Context, isWide: Boolean): RemoteViews {
    try {
      val content = WidgetStore.read(context)?.let { JSONObject(it) }
      val budget = content?.optJSONObject("budget")
      if (budget != null) {
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        val day = budget.getJSONObject("days").optString(today)
        // No text for today means that the period ended.
        return if (day.isEmpty()) {
          message(context, budget.getJSONObject("ended"))
        } else {
          budget(context, budget, day, isWide)
        }
      }
      content?.optJSONObject("message")?.let { return message(context, it) }
    } catch (_: JSONException) {
      // Content from another version of the app: ask to open it again.
    }
    return message(context, null)
  }

  /** Without a message, the layout's own text asks to open the app. */
  private fun message(context: Context, message: JSONObject?): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.spendwise_widget_message)
    if (message != null) {
      views.setTextViewText(R.id.spendwise_widget_title, message.getString("title"))
      views.setTextViewText(R.id.spendwise_widget_text, message.getString("text"))
      views.setTextViewText(R.id.spendwise_widget_button, message.getString("button"))
    }
    openApp(context, views)
    return views
  }

  private fun budget(
    context: Context,
    budget: JSONObject,
    day: String,
    isWide: Boolean
  ): RemoteViews {
    val views = RemoteViews(
      context.packageName,
      if (isWide) R.layout.spendwise_widget_wide else R.layout.spendwise_widget_small
    )
    val isHidden = WidgetStore.isHidden(context)
    val hidden = budget.getJSONObject("hidden")
    val labels = budget.getJSONObject("labels")

    views.setTextViewText(R.id.spendwise_widget_title, budget.getString("title"))
    views.setTextViewText(
      R.id.spendwise_widget_amount,
      if (isHidden) hidden.getString("amount") else budget.getString("amount")
    )
    views.setTextColor(
      R.id.spendwise_widget_amount,
      amountColor(context, budget.getBoolean("overspent"))
    )
    views.setTextViewText(
      R.id.spendwise_widget_text,
      if (isHidden) hidden.getString("note") else day
    )
    views.setTextViewText(R.id.spendwise_widget_budget, budget.getString("name"))

    views.setImageViewResource(
      R.id.spendwise_widget_eye,
      if (isHidden) R.drawable.spendwise_widget_eye_off else R.drawable.spendwise_widget_eye
    )
    views.setContentDescription(
      R.id.spendwise_widget_eye,
      labels.getString(if (isHidden) "show" else "hide")
    )
    views.setContentDescription(R.id.spendwise_widget_add, labels.getString("add"))

    if (isWide) categories(context, views, budget, isHidden, hidden.getString("left"))

    openApp(context, views)
    views.setOnClickPendingIntent(R.id.spendwise_widget_add, addExpense(context))
    views.setOnClickPendingIntent(R.id.spendwise_widget_eye, toggleHidden(context))
    return views
  }

  private fun categories(
    context: Context,
    views: RemoteViews,
    budget: JSONObject,
    isHidden: Boolean,
    hiddenLeft: String
  ) {
    views.setTextViewText(
      R.id.spendwise_widget_categories_title,
      budget.getString("categoriesTitle")
    )
    val categories = budget.getJSONArray("categories")
    categoryRows.forEachIndexed { index, row ->
      val category = categories.optJSONObject(index)
      views.setViewVisibility(row.row, if (category == null) View.INVISIBLE else View.VISIBLE)
      if (category == null) return@forEachIndexed
      val isOver = category.getBoolean("overspent")
      views.setTextViewText(row.name, category.getString("name"))
      views.setTextViewText(row.left, if (isHidden) hiddenLeft else category.getString("left"))
      views.setTextColor(row.left, amountColor(context, isOver))
      views.setProgressBar(row.bar, 100, category.getInt("percentage"), false)
      views.setViewVisibility(row.bar, if (isOver) View.GONE else View.VISIBLE)
      views.setViewVisibility(row.overBar, if (isOver) View.VISIBLE else View.GONE)
    }
  }

  private fun amountColor(context: Context, isOverspent: Boolean) = context.getColor(
    if (isOverspent) R.color.spendwise_widget_overspent else R.color.spendwise_widget_ink
  )

  private fun openApp(context: Context, views: RemoteViews) {
    val intent = launchIntent(context) ?: return
    views.setOnClickPendingIntent(
      android.R.id.background,
      PendingIntent.getActivity(context, 0, intent, FLAGS)
    )
  }

  private fun addExpense(context: Context): PendingIntent? {
    val intent = launchIntent(context) ?: return null
    intent.action = Intent.ACTION_VIEW
    intent.data = Uri.parse(ADD_ADDRESS)
    intent.removeCategory(Intent.CATEGORY_LAUNCHER)
    return PendingIntent.getActivity(context, 1, intent, FLAGS)
  }

  private fun toggleHidden(context: Context): PendingIntent {
    val intent = Intent(context, SmallWidgetProvider::class.java)
      .setAction(WidgetProvider.ACTION_TOGGLE_HIDDEN)
    return PendingIntent.getBroadcast(context, 2, intent, FLAGS)
  }

  private fun launchIntent(context: Context) =
    context.packageManager.getLaunchIntentForPackage(context.packageName)
}
