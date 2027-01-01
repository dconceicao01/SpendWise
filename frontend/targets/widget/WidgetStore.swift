import Foundation

/// What the app wrote for the widget. See widget-content.ts.
struct WidgetContent: Decodable {
  struct Message: Decodable {
    let title: String
    let text: String
    let button: String
  }

  struct Category: Decodable {
    let name: String
    let left: String
    let overspent: Bool
    let percentage: Double
  }

  struct Hidden: Decodable {
    let amount: String
    let note: String
    let left: String
  }

  struct Labels: Decodable {
    let add: String
    let hide: String
    let show: String
  }

  struct Budget: Decodable {
    let name: String
    let title: String
    let amount: String
    let overspent: Bool
    let days: [String: String]
    let categoriesTitle: String
    let categories: [Category]
    let hidden: Hidden
    let ended: Message
    let labels: Labels
  }

  let message: Message?
  let budget: Budget?
}

enum WidgetStore {
  private static let hiddenKey = "spendwiseWidgetHidden"

  private static var settings: UserDefaults? {
    AppGroup.name.flatMap { UserDefaults(suiteName: $0) }
  }

  /// Nil when nothing was written yet, or by another version of the app.
  static func read() -> WidgetContent? {
    guard let file = AppGroup.file, let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(WidgetContent.self, from: data)
  }

  static var isHidden: Bool { settings?.bool(forKey: hiddenKey) ?? false }

  static func toggleHidden() {
    settings?.set(!isHidden, forKey: hiddenKey)
  }
}
