import { requestAddFrom } from "@/features/widget/add-request";

/**
 * The widget's "+" is not a page of its own. It opens the app where it was, so
 * that nothing is lost, and the budget then shows its form.
 */
export function redirectSystemPath({ path }: { path: string }) {
  return requestAddFrom(path) ? "/" : path;
}
