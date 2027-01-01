import Foundation

/// The few texts that the app does not write: those of the list of widgets, and
/// the one shown before the app was ever opened.
enum WidgetText {
  private static let isPortuguese =
    Locale.preferredLanguages.first?.lowercased().hasPrefix("pt") ?? false

  private static func text(_ portuguese: String, _ english: String) -> String {
    isPortuguese ? portuguese : english
  }

  static let description = text(
    "Quanto ainda podes gastar, no total e por categoria",
    "How much you can still spend, in total and by category")

  static let empty = WidgetContent.Message(
    title: "SpendWise",
    text: text(
      "Abre o SpendWise para veres quanto podes gastar.",
      "Open SpendWise to see how much you can spend."),
    button: text("Abrir", "Open"))

  /// Only for the preview in the list of widgets.
  static let sample = WidgetEntry.Content.budget(
    WidgetContent.Budget(
      name: text("Casa", "Home"),
      title: text("Ainda podes gastar", "Left to spend"),
      amount: text("444,85 €", "€444.85"),
      overspent: false,
      days: [:],
      categoriesTitle: text("Resta por categoria", "Left by category"),
      categories: [
        .init(
          name: text("Lazer", "Leisure"), left: text("-21,00 €", "-€21.00"),
          overspent: true, percentage: 100),
        .init(
          name: text("Renda", "Rent"), left: text("55,00 €", "€55.00"),
          overspent: false, percentage: 92),
        .init(
          name: text("Supermercado", "Groceries"), left: text("186,95 €", "€186.95"),
          overspent: false, percentage: 50),
      ],
      hidden: .init(amount: "••••", note: "", left: "••••"),
      ended: empty,
      labels: .init(
        add: text("Adicionar despesa", "Add expense"),
        hide: text("Esconder valores", "Hide amounts"),
        show: text("Mostrar valores", "Show amounts"))),
    day: text("148,28 € por dia\nnos 3 dias que faltam", "€148.28 a day\nfor the 3 days left"))
}
