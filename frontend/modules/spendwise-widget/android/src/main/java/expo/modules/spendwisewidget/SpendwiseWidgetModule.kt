package expo.modules.spendwisewidget

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app hand the widget its content. See widget-content.ts. */
class SpendwiseWidgetModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SpendwiseWidget")

    Function("save") { content: String ->
      if (WidgetStore.save(context, content)) WidgetProvider.updateAll(context)
    }

    Function("read") {
      WidgetStore.read(context)
    }
  }
}
