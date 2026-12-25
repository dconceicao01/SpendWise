import { useLocalSearchParams } from "expo-router";

/**
 * Reads the token from the route rather than from the last opened URL: when the
 * app is already running, or after a sign-in callback, that URL is another one.
 */
export function useInvitationToken(): string | null {
  const { "#": fragment, token } = useLocalSearchParams<{
    "#"?: string;
    token?: string;
  }>();
  return new URLSearchParams(fragment ?? "").get("token") || token || null;
}
