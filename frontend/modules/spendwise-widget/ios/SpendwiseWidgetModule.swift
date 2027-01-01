import ExpoModulesCore
import WidgetKit

/// Lets the app hand the widget its content, and hear its "+". The widget is in
/// targets/widget, and the content in widget-content.ts.
public final class SpendwiseWidgetModule: Module {
  /// Also the name of the request in AddExpenseIntent.swift.
  private static let addRequest = "SpendwiseWidgetAddRequest"
  private static let addRequestLasts: TimeInterval = 60

  private var observer: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("SpendwiseWidget")

    Events("onAddRequest")

    Function("save") { (content: String) in
      guard var file = AppGroup.file else { throw MissingAppGroupException() }
      let data = Data(content.utf8)
      if (try? Data(contentsOf: file)) == data { return }
      // Readable while the phone is locked, as the widget can be drawn then.
      try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try file.setResourceValues(values)
      WidgetCenter.shared.reloadAllTimelines()
    }

    Function("read") { () -> String? in
      guard let file = AppGroup.file, let data = try? Data(contentsOf: file) else { return nil }
      return String(data: data, encoding: .utf8)
    }

    // True once for each touch of the "+". One that the app never answered,
    // because it was closed while opening, is forgotten after a minute.
    Function("takeAddRequest") { () -> Bool in
      let requestedAt = UserDefaults.standard.double(forKey: Self.addRequest)
      UserDefaults.standard.removeObject(forKey: Self.addRequest)
      return abs(Date().timeIntervalSince1970 - requestedAt) < Self.addRequestLasts
    }

    OnStartObserving {
      self.stopObserving()
      self.observer = NotificationCenter.default.addObserver(
        forName: Notification.Name(Self.addRequest), object: nil, queue: nil
      ) { [weak self] _ in
        self?.sendEvent("onAddRequest")
      }
    }

    OnStopObserving {
      self.stopObserving()
    }

    OnDestroy {
      self.stopObserving()
    }
  }

  private func stopObserving() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
  }
}

private final class MissingAppGroupException: Exception {
  override var reason: String {
    "This copy of the app was signed without the app group that the widget needs"
  }
}
