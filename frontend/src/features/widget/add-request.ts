/** The address that the widget's "+" opens. */
const addAddress = /^spendwise:\/{2,3}widget\/add\/?$/;

let isRequested = false;
const listeners = new Set<() => void>();

function update(next: boolean) {
  if (isRequested === next) return;
  isRequested = next;
  listeners.forEach((listener) => listener());
}

export function requestAdd() {
  update(true);
}

/** Returns true when the address is the widget's, and remembers the request. */
export function requestAddFrom(address: string) {
  if (!addAddress.test(address)) return false;
  requestAdd();
  return true;
}

export function isAddRequested() {
  return isRequested;
}

export function finishAddRequest() {
  update(false);
}

export function subscribeAddRequest(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
