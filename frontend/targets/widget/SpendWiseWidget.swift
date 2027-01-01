import AppIntents
import SwiftUI
import WidgetKit

@main
struct SpendWiseWidgets: WidgetBundle {
  var body: some Widget {
    SpendWiseWidget()
  }
}

struct SpendWiseWidget: Widget {
  static let kind = "SpendWiseWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: Self.kind, provider: WidgetTimeline()) { entry in
      WidgetView(entry: entry)
    }
    .configurationDisplayName("SpendWise")
    .description(WidgetText.description)
    .supportedFamilies([.systemSmall, .systemMedium])
    .contentMarginsDisabled()
  }
}

/// The eye. iOS updates the widget by itself after it runs.
struct ToggleHiddenIntent: AppIntent {
  static let title: LocalizedStringResource = "SpendWise"
  static let isDiscoverable = false

  func perform() async throws -> some IntentResult {
    WidgetStore.toggleHidden()
    // The other size may be on the home screen too.
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}
