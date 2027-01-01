import AppIntents
import SwiftUI
import WidgetKit

/// The same colours as the Android widget, in
/// modules/spendwise-widget/android/src/main/res/values/spendwise_widget_colors.xml.
struct WidgetColors {
  var background = Color(hex: 0xE6F0E7)
  var border = Color(hex: 0xBCD3C0)
  var panel = Color.white
  var ink = Color(hex: 0x18291F)
  var muted = Color(hex: 0x4C5D52)
  var green = Color(hex: 0x285C3C)
  var name = Color(hex: 0x285C3C)
  var onGreen = Color.white
  var bar = Color(hex: 0x47805A)
  var track = Color(hex: 0xE3E9E3)
  var overspent = Color(hex: 0xA33024)

  /// For when iOS takes the background away: the tinted and clear home
  /// screens, and StandBy. All of them are light text on something dark.
  static let withoutBackground = WidgetColors(
    ink: .white,
    muted: .white.opacity(0.75),
    green: .white.opacity(0.25),
    name: .white,
    bar: .white,
    track: .white.opacity(0.25),
    overspent: Color(hex: 0xFF9A8C))
}

extension Color {
  fileprivate init(hex: UInt32) {
    self.init(
      red: Double((hex >> 16) & 0xFF) / 255,
      green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255)
  }
}

struct WidgetView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var renderingMode
  @Environment(\.showsWidgetContainerBackground) private var hasBackground

  let entry: WidgetEntry

  private var colors: WidgetColors {
    renderingMode == .fullColor && hasBackground ? WidgetColors() : .withoutBackground
  }

  private var hasCategories: Bool {
    guard case .budget = entry.content else { return false }
    return family == .systemMedium
  }

  var body: some View {
    Group {
      switch entry.content {
      case .message(let message):
        MessageView(message: message, colors: colors)
      case .budget(let budget, let day):
        HStack(spacing: 0) {
          TotalView(budget: budget, day: day, isHidden: entry.isHidden, colors: colors)
            .frame(maxWidth: .infinity)
          if hasCategories {
            CategoriesView(budget: budget, isHidden: entry.isHidden, colors: colors)
              .frame(maxWidth: .infinity)
          }
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    // The widget has a fixed size, so very large text would not fit in it.
    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    .containerBackground(for: .widget) {
      HStack(spacing: 0) {
        colors.background
        if hasCategories { colors.panel }
      }
      .overlay(ContainerRelativeShape().strokeBorder(colors.border, lineWidth: 1))
    }
  }
}

private struct TotalView: View {
  @ScaledMetric(relativeTo: .caption) private var titleSize = 12
  @ScaledMetric(relativeTo: .caption) private var textSize = 11.5
  @ScaledMetric(relativeTo: .caption) private var nameSize = 11

  let budget: WidgetContent.Budget
  let day: String
  let isHidden: Bool
  let colors: WidgetColors

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 0) {
        Text(budget.title)
          .font(.system(size: titleSize, weight: .semibold))
          .foregroundStyle(colors.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Spacer(minLength: 0)
        Button(intent: ToggleHiddenIntent()) {
          Image(systemName: isHidden ? "eye.slash" : "eye")
            .font(.system(size: 13))
            .foregroundStyle(colors.muted)
            .frame(width: 44, height: 42)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(isHidden ? budget.labels.show : budget.labels.hide)
      }
      Text(isHidden ? budget.hidden.amount : budget.amount)
        .font(.system(size: 26, weight: .bold))
        .foregroundStyle(budget.overspent ? colors.overspent : colors.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        .privacySensitive()
        .padding(.top, -6)
        .padding(.trailing, 12)
      Text(isHidden ? budget.hidden.note : day)
        .font(.system(size: textSize))
        .foregroundStyle(colors.muted)
        .lineLimit(2)
        .minimumScaleFactor(0.7)
        .privacySensitive()
        .padding(.top, 2)
        .padding(.trailing, 10)
      Spacer(minLength: 0)
      HStack(spacing: 4) {
        Text(budget.name)
          .font(.system(size: nameSize, weight: .semibold))
          .foregroundStyle(colors.name)
          .lineLimit(1)
        Spacer(minLength: 0)
        Button(intent: AddExpenseIntent()) {
          Image(systemName: "plus")
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(colors.onGreen)
            .frame(width: 38, height: 38)
            .background(Circle().fill(colors.green))
            .padding(.trailing, 10)
            .padding(.bottom, 10)
            .padding(.leading, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(budget.labels.add)
      }
    }
    .padding(.leading, 14)
    .padding(.top, 4)
  }
}

private struct CategoriesView: View {
  @ScaledMetric(relativeTo: .caption) private var textSize = 11.5

  let budget: WidgetContent.Budget
  let isHidden: Bool
  let colors: WidgetColors

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(budget.categoriesTitle)
        .font(.system(size: textSize))
        .foregroundStyle(colors.muted)
        .lineLimit(1)
      // Always three places, so that fewer categories keep the same height.
      ForEach(0..<3, id: \.self) { index in
        Spacer(minLength: 4)
        if index < budget.categories.count {
          row(budget.categories[index])
        } else {
          row(.init(name: " ", left: " ", overspent: false, percentage: 0)).hidden()
        }
      }
    }
    .padding(EdgeInsets(top: 14, leading: 14, bottom: 15, trailing: 16))
  }

  private func row(_ category: WidgetContent.Category) -> some View {
    VStack(spacing: 4) {
      HStack(spacing: 6) {
        Text(category.name)
          .foregroundStyle(colors.ink)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(isHidden ? budget.hidden.left : category.left)
          .foregroundStyle(category.overspent ? colors.overspent : colors.ink)
          .privacySensitive()
          .layoutPriority(1)
      }
      .font(.system(size: textSize, weight: .semibold))
      .lineLimit(1)
      GeometryReader { area in
        ZStack(alignment: .leading) {
          Capsule().fill(colors.track)
          Capsule()
            .fill(category.overspent ? colors.overspent : colors.bar)
            .frame(width: area.size.width * min(max(category.percentage, 0), 100) / 100)
        }
      }
      .frame(height: 6)
      .privacySensitive()
      .accessibilityHidden(true)
    }
    .accessibilityElement(children: .combine)
  }
}

private struct MessageView: View {
  @ScaledMetric(relativeTo: .caption) private var titleSize = 12
  @ScaledMetric(relativeTo: .caption) private var textSize = 11.5

  let message: WidgetContent.Message
  let colors: WidgetColors

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(message.title)
        .font(.system(size: titleSize, weight: .semibold))
        .foregroundStyle(colors.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
      Text(message.text)
        .font(.system(size: textSize))
        .foregroundStyle(colors.muted)
        .minimumScaleFactor(0.8)
      Spacer(minLength: 0)
      // Only drawn: touching anywhere on the widget opens the app.
      Text(message.button)
        .font(.system(size: titleSize, weight: .semibold))
        .foregroundStyle(colors.onGreen)
        .lineLimit(1)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(Capsule().fill(colors.green))
        .frame(maxWidth: .infinity, alignment: .trailing)
    }
    .padding(14)
  }
}
