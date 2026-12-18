import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { bookingProfileGaps } from "@/lib/registration-rules";
import { getMyAccount } from "@/lib/registration.functions";

export type BookingAccount =
  | { mode: "loading" }
  | { mode: "guest" }
  /** Signed in, but the account could not be loaded or is not available yet: never book as a guest. */
  | { mode: "error"; retry: () => void }
  | {
      mode: "account";
      fullName: string;
      phone: string | null;
      gaps: ReturnType<typeof bookingProfileGaps>;
    };

/**
 * Whether the visitor books as a guest or from their account. Decided in the browser only to pick the
 * form; the server decides again from the verified session.
 */
export function useBookingAccount(enabled: boolean): BookingAccount {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [sessionError, setSessionError] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    // A definitive auth event is newer than the initial async getSession() snapshot.
    // Do not let that potentially stale snapshot overwrite the event's state.
    let authEventVersion = 0;

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session) {
        authEventVersion += 1;
        setSessionError(false);
        setSignedIn(true);
      } else if (event === "SIGNED_OUT") {
        authEventVersion += 1;
        setSessionError(false);
        setSignedIn(false);
      }
      // Ignore null INITIAL_SESSION / refresh events; getSession() confirms signed-out state.
    });

    const versionAtLookup = authEventVersion;
    void supabase.auth
      .getSession()
      .then(({ data: sessionData, error }) => {
        if (!active || authEventVersion !== versionAtLookup) return;
        if (error) {
          setSessionError(true);
          return;
        }
        setSessionError(false);
        setSignedIn(!!sessionData.session);
      })
      .catch(() => {
        if (active && authEventVersion === versionAtLookup) setSessionError(true);
      });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [enabled, sessionAttempt]);

  const account = useQuery({
    queryKey: ["account"],
    queryFn: () => getMyAccount(),
    enabled: enabled && signedIn === true,
    retry: 1,
  });

  if (!enabled || (signedIn === null && !sessionError)) return { mode: "loading" };
  if (sessionError)
    return { mode: "error", retry: () => setSessionAttempt((attempt) => attempt + 1) };
  if (signedIn === false) return { mode: "guest" };

  // A signed-in visitor stays signed in: failed, unavailable, or incomplete account data is never guest mode.
  if (account.isError && !account.isFetching)
    return { mode: "error", retry: () => void account.refetch() };
  if (!account.data) return { mode: "loading" };
  // Migration 0007 not applied (or an unexpected response): account booking is unavailable.
  if (account.data.ready !== true) return { mode: "error", retry: () => void account.refetch() };

  const profile = account.data.profile;
  return {
    mode: "account",
    fullName: profile?.fullName ?? "",
    phone: profile?.phone ?? null,
    gaps: bookingProfileGaps(profile, account.data.requireVerifiedPhone),
  };
}
