import Foundation

/// The folder that the app and the widget share. The app has the same code in
/// modules/spendwise-widget/ios/AppGroup.swift: change both.
enum AppGroup {
  /// Nil when this copy of the app was signed without a group.
  static let name: String? = (signedNames + [defaultName]).first {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil
  }

  /// What the app last wrote for the widget.
  static var file: URL? {
    name
      .flatMap { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) }?
      .appendingPathComponent("spendwise-widget.json")
  }

  /// Installing with a free Apple ID can rename the group. The name in use is
  /// then in the signing profile, which copies from the App Store do not have.
  private static var signedNames: [String] {
    guard
      let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
      let profile = try? Data(contentsOf: url),
      let start = profile.range(of: Data("<plist".utf8)),
      let end = profile.range(of: Data("</plist>".utf8), in: start.lowerBound..<profile.endIndex),
      let plist = try? PropertyListSerialization.propertyList(
        from: profile[start.lowerBound..<end.upperBound], format: nil) as? [String: Any],
      let entitlements = plist["Entitlements"] as? [String: Any]
    else { return [] }
    return entitlements["com.apple.security.application-groups"] as? [String] ?? []
  }

  /// The widget's bundle id is the app's plus ".widget".
  private static var defaultName: String {
    let widget = Bundle.main.bundleIdentifier ?? ""
    return "group." + widget.split(separator: ".").dropLast().joined(separator: ".")
  }
}
