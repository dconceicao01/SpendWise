/** Browsers have their own back button, so there is nothing to handle here. */
export function useAndroidBack(onBack: () => boolean) {
  void onBack;
}
