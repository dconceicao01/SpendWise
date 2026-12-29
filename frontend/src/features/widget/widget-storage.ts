import { requireOptionalNativeModule } from "expo";
import type { WidgetContent } from "./widget-content";

type WidgetModule = {
  save(content: string): void;
  read(): string | null;
};

/** Only in the Android app; the website and iPhones have no widget. */
const widget = requireOptionalNativeModule<WidgetModule>("SpendwiseWidget");

export function saveWidget(content: WidgetContent) {
  try {
    widget?.save(JSON.stringify(content));
  } catch {
    // The app works the same when the widget cannot be updated.
  }
}

/** The budget that is on the widget now, if any. */
export function widgetBudgetId(): string | null {
  try {
    const saved = widget?.read();
    if (!saved) return null;
    return (JSON.parse(saved) as WidgetContent).budget?.id ?? null;
  } catch {
    return null;
  }
}
