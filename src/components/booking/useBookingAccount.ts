import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { bookingProfileGaps } from "@/lib/registration-rules";
import { getMyAccount } from "@/lib/registration.functions";

export type BookingAccount =
  | { mode: "loading" }
  | { mode: "guest" }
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
  });
  if (signedIn === null) return { mode: "loading" };
  if (!signedIn) return { mode: "guest" };
  if (!account.data) return account.isError ? { mode: "guest" } : { mode: "loading" };
  // Before migration 0007 there are no profiles: keep the guest form.
  if (!account.data.ready) return { mode: "guest" };
  const profile = account.data.profile;
  return {
    mode: "account",
    fullName: profile?.fullName ?? "",
    phone: profile?.phone ?? null,
    gaps: bookingProfileGaps(profile, account.data.requireVerifiedPhone),
  };
}
