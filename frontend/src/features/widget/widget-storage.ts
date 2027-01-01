import { requireOptionalNativeModule } from "expo";
import { requestAdd } from "./add-request";
import type { WidgetContent } from "./widget-content";

type WidgetModule = {
  save(content: string): void;
  read(): string | null;
  /** Only on iPhones, where the "+" opens the app without an address. */
  takeAddRequest?(): boolean;
  addListener?(event: "onAddRequest", listener: () => void): Subscription;
};
type Subscription = { remove(): void };

/** Only in the apps for phones; the website has no widget. */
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

/** Hears the "+" of the iPhone widget. Android's arrives as an address. */
export function watchWidgetAdd() {
  const takeRequest = () => {
    if (widget?.takeAddRequest?.()) requestAdd();
  };
  // Listens first, so that a touch while this runs is not missed.
  const subscription = widget?.takeAddRequest
    ? widget.addListener?.("onAddRequest", takeRequest)
    : undefined;
  takeRequest();
  return () => subscription?.remove();
}
