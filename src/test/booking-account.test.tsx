import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as null | { access_token: string } }));
const getMyAccount = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: session.current } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));
vi.mock("@/lib/registration.functions", () => ({ getMyAccount }));

import { useBookingAccount } from "@/components/booking/useBookingAccount";

const account = {
  ready: true,
  profile: { fullName: "سارا رضایی", phone: "09123456789", phoneVerified: false },
  invitations: [],
  isAdmin: false,
  requireVerifiedPhone: false,
};

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  session.current = null;
  getMyAccount.mockReset();
});

describe("who books: guest or account", () => {
  it("a signed-out visitor books as a guest", async () => {
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("guest"));
    expect(getMyAccount).not.toHaveBeenCalled();
  });

  it("a signed-in visitor whose account loads books from the account", async () => {
    session.current = { access_token: "t" };
    getMyAccount.mockResolvedValue(account);
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("account"));
    expect(result.current).toMatchObject({ fullName: "سارا رضایی", gaps: [] });
  });

  it("an incomplete profile stays in account mode with its gaps (no guest fallback)", async () => {
    session.current = { access_token: "t" };
    getMyAccount.mockResolvedValue({
      ...account,
      profile: { fullName: "", phone: null, phoneVerified: false },
    });
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("account"));
    expect(result.current).toMatchObject({ gaps: ["name", "phone"] });
  });

  it("a signed-in visitor whose account fails to load gets an error, never guest mode", async () => {
    session.current = { access_token: "t" };
    getMyAccount.mockRejectedValue(new Error("network"));
    const modes: string[] = [];
    const { result } = renderHook(
      () => {
        const r = useBookingAccount(true);
        modes.push(r.mode);
        return r;
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.mode).toBe("error"));
    expect(modes).not.toContain("guest");
  });

  it("retry after a failure loads the account", async () => {
    session.current = { access_token: "t" };
    getMyAccount.mockRejectedValue(new Error("network"));
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("error"));
    getMyAccount.mockResolvedValue(account);
    act(() => {
      if (result.current.mode === "error") result.current.retry();
    });
    await waitFor(() => expect(result.current.mode).toBe("account"));
  });
});
