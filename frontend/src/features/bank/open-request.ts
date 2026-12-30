/** What a tapped notification asks to see, until the budget shows it. */
export type BankPlace = "list" | "profile";

let requested: BankPlace | null = null;
const listeners = new Set<() => void>();

export function requestBankPlace(place: BankPlace | null) {
  if (requested === place) return;
  requested = place;
  listeners.forEach((listener) => listener());
}

export function requestedBankPlace() {
  return requested;
}

export function subscribeBankPlace(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
