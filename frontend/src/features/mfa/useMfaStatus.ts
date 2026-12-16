import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export type MfaStatus =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; factorIds: string[]; needsChallenge: boolean };

export function resolveMfaStatus(
  factors: { id: string; status: string }[],
  currentLevel: string | null,
): MfaStatus {
  if (currentLevel !== "aal1" && currentLevel !== "aal2")
    return { state: "error" };
  const ids = factors
    .filter((factor) => factor.status === "verified")
    .map((factor) => factor.id);
  return {
    state: "ready",
    factorIds: ids,
    needsChallenge: ids.length > 0 && currentLevel !== "aal2",
  };
}

export function useMfaStatus(session: Session | null) {
  const token = session?.access_token;
  const [result, setResult] = useState<{
    token: string;
    status: MfaStatus;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token || !supabase) return;
    let active = true;
    const client = supabase;
    async function check() {
      try {
        const [factors, assurance] = await Promise.all([
          client!.auth.mfa.listFactors(),
          client!.auth.mfa.getAuthenticatorAssuranceLevel(),
        ]);
        if (factors.error || assurance.error || !assurance.data?.currentLevel)
          throw new Error("MFA check failed");
        const status = resolveMfaStatus(
          factors.data.totp,
          assurance.data.currentLevel,
        );
        if (active) setResult({ token: token!, status });
      } catch {
        if (active) setResult({ token: token!, status: { state: "error" } });
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [token, attempt]);

  const status: MfaStatus = !token
    ? { state: "ready", factorIds: [], needsChallenge: false }
    : result?.token === token
      ? result.status
      : { state: "loading" };
  function retry() {
    setResult(null);
    setAttempt((value) => value + 1);
  }
  return { status, retry };
}
