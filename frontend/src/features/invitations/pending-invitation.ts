import type { Href } from "expo-router";

export type InvitationPath = "/invitations/accept" | "/trips/accept";

let pendingInvitation: Href | null = null;
const listeners = new Set<() => void>();

function update(next: Href | null) {
  if (pendingInvitation === next) return;
  pendingInvitation = next;
  listeners.forEach((listener) => listener());
}

/**
 * Keeps an invitation while the person signs in. It is a one-time secret, so
 * it stays in memory and is never written to storage.
 */
export function rememberInvitation(path: InvitationPath, token: string) {
  update(`${path}#token=${encodeURIComponent(token)}`);
}

export function forgetInvitation() {
  update(null);
}

export function getPendingInvitation() {
  return pendingInvitation;
}

export function subscribePendingInvitation(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
