import AppIntents
import Foundation

/// The widget's "+". iOS runs it inside the app, which is why this file belongs
/// to both the app and the widget. SpendwiseWidgetModule.swift hears it.
@available(iOS 17.0, *)
struct AddExpenseIntent: AppIntent {
  static let title: LocalizedStringResource = "SpendWise +"
  static let isDiscoverable = false
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    let name = "SpendwiseWidgetAddRequest"
    // Kept for an app that is still opening, and announced to one already open.
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: name)
    NotificationCenter.default.post(name: Notification.Name(name), object: nil)
    return .result()
  }
}
