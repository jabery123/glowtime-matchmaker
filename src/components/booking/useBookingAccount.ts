import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { bookingProfileGaps } from "@/lib/registration-rules";
import { getMyAccount } from "@/lib/registration.functions";

export type BookingAccount =
  | { mode: "loading" }
  | { mode: "guest" }
  /** Signed in, but the account could not be loaded: never book as a guest, offer a retry. */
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
  useEffect(() => {
    if (!enabled) return;
    void supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, [enabled]);
  const account = useQuery({
    queryKey: ["account"],
    queryFn: () => getMyAccount(),
    enabled: signedIn === true,
    retry: 1,
  });
  if (signedIn === null) return { mode: "loading" };
  if (!signedIn) return { mode: "guest" };
  // A signed-in visitor stays signed in: a failed load is an error to retry, never a guest booking.
  if (account.isError && !account.isFetching)
    return { mode: "error", retry: () => void account.refetch() };
  if (!account.data) return { mode: "loading" };
  // The database has no accounts yet (migration 0007 not applied): account booking cannot exist there,
  // so the guest form stays, as before this branch.
  if (!account.data.ready) return { mode: "guest" };
  const profile = account.data.profile;
  return {
    mode: "account",
    fullName: profile?.fullName ?? "",
    phone: profile?.phone ?? null,
    gaps: bookingProfileGaps(profile, account.data.requireVerifiedPhone),
  };
}
