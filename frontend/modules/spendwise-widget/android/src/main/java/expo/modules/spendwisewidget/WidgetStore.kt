package expo.modules.spendwisewidget

import android.content.Context
import android.util.AtomicFile
import java.io.File
import java.io.IOException

/** The widget's content, in the app's private storage and never in a backup. */
internal object WidgetStore {
  private const val SETTINGS = "spendwise_widget"
  private const val HIDDEN = "hidden"

  private fun file(context: Context) =
    AtomicFile(File(context.noBackupFilesDir, "spendwise-widget.json"))

  /** Returns false when the content was already there. */
  @Synchronized
  fun save(context: Context, content: String): Boolean {
    if (read(context) == content) return false
    val file = file(context)
    val output = file.startWrite()
    try {
      output.write(content.toByteArray())
      file.finishWrite(output)
    } catch (error: IOException) {
      file.failWrite(output)
      throw error
    }
    return true
  }

  @Synchronized
  fun read(context: Context): String? =
    try {
      file(context).readFully().toString(Charsets.UTF_8)
    } catch (_: IOException) {
      null
    }

  private fun settings(context: Context) =
    context.getSharedPreferences(SETTINGS, Context.MODE_PRIVATE)

  fun isHidden(context: Context) = settings(context).getBoolean(HIDDEN, false)

  fun toggleHidden(context: Context) {
    settings(context).edit().putBoolean(HIDDEN, !isHidden(context)).apply()
  }
}
