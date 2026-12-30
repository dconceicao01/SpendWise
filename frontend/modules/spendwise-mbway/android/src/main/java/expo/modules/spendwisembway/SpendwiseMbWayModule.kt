package expo.modules.spendwisembway

import android.content.ActivityNotFoundException
import android.content.Intent
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Opens the MB WAY app on its first screen. Nothing is sent to it. */
class SpendwiseMbWayModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SpendwiseMbWay")

    // False when MB WAY is not installed.
    Function("open") {
      val intent = context.packageManager.getLaunchIntentForPackage(MB_WAY)
        ?: return@Function false
      try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (_: ActivityNotFoundException) {
        false
      }
    }
  }

  private companion object {
    const val MB_WAY = "pt.sibs.android.mbway"
  }
}
