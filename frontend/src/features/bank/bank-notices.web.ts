/** The website has no notifications: the list shows what is new when it opens. */
export async function askForNotices() {
  return true;
}

export function startBankNotices() {
  return () => undefined;
}
