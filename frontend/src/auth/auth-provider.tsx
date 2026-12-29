import type { PropsWithChildren } from "react";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthContext } from "@/auth/auth-context";
import { widgetMessage } from "@/features/widget/widget-content";
import { saveWidget } from "@/features/widget/widget-storage";
import i18n from "@/i18n/i18n";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) return;

    let isMounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      // Nobody's numbers stay on the home screen after signing out.
      if (!nextSession) saveWidget(widgetMessage("signedOut", i18n.t));
      if (isMounted) {
        setSession(nextSession);
        setIsLoading(false);
      }
    });

    void supabase.auth.getSession().then(
      ({ data }) => {
        if (isMounted) {
          setSession(data.session);
          setIsLoading(false);
        }
      },
      () => {
        if (isMounted) {
          setSession(null);
          setIsLoading(false);
        }
      },
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <AuthContext.Provider value={{ isLoading, session }}>
      {children}
    </AuthContext.Provider>
  );
}
