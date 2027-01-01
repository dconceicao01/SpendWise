import WidgetKit

struct WidgetEntry: TimelineEntry {
  enum Content {
    case budget(WidgetContent.Budget, day: String)
    case message(WidgetContent.Message)
  }

  let date: Date
  let content: Content
  let isHidden: Bool
}

struct WidgetTimeline: TimelineProvider {
  /// iOS asks again after these days, so a long period needs no more at once.
  private static let daysAtOnce = 14

  func placeholder(in context: Context) -> WidgetEntry {
    WidgetEntry(date: .now, content: WidgetText.sample, isHidden: false)
  }

  func getSnapshot(in context: Context, completion: @escaping (WidgetEntry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : Self.entries()[0])
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<WidgetEntry>) -> Void) {
    let entries = Self.entries()
    // A message stays until the app is opened, and the app then updates it.
    if case .message = entries[entries.count - 1].content {
      completion(Timeline(entries: entries, policy: .never))
    } else {
      completion(Timeline(entries: entries, policy: .atEnd))
    }
  }

  private static func entries() -> [WidgetEntry] {
    entries(from: .now, content: WidgetStore.read(), isHidden: WidgetStore.isHidden)
  }

  /// One entry for now and one for each midnight: the amount per day changes
  /// then, and so may the period.
  static func entries(from now: Date, content: WidgetContent?, isHidden: Bool) -> [WidgetEntry] {
    guard let budget = content?.budget else {
      let message = content?.message ?? WidgetText.empty
      return [WidgetEntry(date: now, content: .message(message), isHidden: isHidden)]
    }

    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    var entries: [WidgetEntry] = []
    var date = now
    for _ in 0..<daysAtOnce {
      // No text for a day means that the period ended.
      guard let day = budget.days[key(date, calendar)] else {
        entries.append(
          WidgetEntry(date: date, content: .message(budget.ended), isHidden: isHidden))
        break
      }
      entries.append(
        WidgetEntry(date: date, content: .budget(budget, day: day), isHidden: isHidden))
      guard let tomorrow = calendar.date(byAdding: .day, value: 1, to: date) else { break }
      date = calendar.startOfDay(for: tomorrow)
    }
    return entries
  }

  private static func key(_ date: Date, _ calendar: Calendar) -> String {
    let day = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
  }
}
