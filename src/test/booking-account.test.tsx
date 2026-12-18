import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  session: null as null | { access_token: string },
  error: null as null | Error,
  getSession: vi.fn(),
  authCallback: null as null | ((event: string, session: null | { access_token: string }) => void),
}));
const getMyAccount = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => auth.getSession(),
      onAuthStateChange: (callback: (event: string, session: null | { access_token: string }) => void) => {
        auth.authCallback = callback;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  auth.session = null;
  auth.error = null;
  auth.authCallback = null;
  auth.getSession.mockReset();
  auth.getSession.mockImplementation(() =>
    Promise.resolve({ data: { session: auth.session }, error: auth.error }),
  );
  getMyAccount.mockReset();
});

describe("who books: guest or account", () => {
  it("a signed-out visitor books as a guest", async () => {
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("guest"));
    expect(getMyAccount).not.toHaveBeenCalled();
  });

  it("a signed-in visitor whose account loads books from the account", async () => {
    auth.session = { access_token: "t" };
    getMyAccount.mockResolvedValue(account);
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("account"));
    expect(result.current).toMatchObject({ fullName: "سارا رضایی", gaps: [] });
  });

  it("an incomplete profile stays in account mode with its gaps (no guest fallback)", async () => {
    auth.session = { access_token: "t" };
    getMyAccount.mockResolvedValue({
      ...account,
      profile: { fullName: "", phone: null, phoneVerified: false },
    });
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("account"));
    expect(result.current).toMatchObject({ gaps: ["name", "phone"] });
  });

  it.each([
    ["migration 0007 is not applied", { ...account, ready: false }],
    ["the readiness flag is missing", { ...account, ready: undefined }],
  ])("a signed-in visitor is blocked when %s", async (_label, response) => {
    auth.session = { access_token: "t" };
    getMyAccount.mockResolvedValue(response);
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
    expect(result.current.mode === "error").toBe(true);
  });

  it("a signed-in visitor whose account fails to load gets an error, never guest mode", async () => {
    auth.session = { access_token: "t" };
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

  it("an auth-session lookup error is not treated as signed out", async () => {
    auth.getSession.mockRejectedValueOnce(new Error("session lookup failed"));
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("error"));
    expect(getMyAccount).not.toHaveBeenCalled();
  });

  it("retry after an account failure loads the account", async () => {
    auth.session = { access_token: "t" };
    getMyAccount.mockRejectedValue(new Error("network"));
    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(result.current.mode).toBe("error"));
    getMyAccount.mockResolvedValue(account);
    act(() => {
      if (result.current.mode === "error") result.current.retry();
    });
    await waitFor(() => expect(result.current.mode).toBe("account"));
  });

  it("a late signed-out getSession snapshot cannot override a newer SIGNED_IN event", async () => {
    const lookup = deferred<{ data: { session: null | { access_token: string } }; error: null }>();
    auth.getSession.mockReturnValueOnce(lookup.promise);
    getMyAccount.mockResolvedValue(account);

    const modes: string[] = [];
    const { result } = renderHook(
      () => {
        const current = useBookingAccount(true);
        modes.push(current.mode);
        return current;
      },
      { wrapper },
    );

    await waitFor(() => expect(auth.authCallback).toBeTypeOf("function"));
    act(() => auth.authCallback?.("SIGNED_IN", { access_token: "fresh" }));
    await waitFor(() => expect(result.current.mode).toBe("account"));

    await act(async () => {
      lookup.resolve({ data: { session: null }, error: null });
      await lookup.promise;
    });

    expect(result.current.mode).toBe("account");
    expect(modes).not.toContain("guest");
  });

  it("a late signed-in getSession snapshot cannot override a newer SIGNED_OUT event", async () => {
    const lookup = deferred<{ data: { session: null | { access_token: string } }; error: null }>();
    auth.getSession.mockReturnValueOnce(lookup.promise);

    const { result } = renderHook(() => useBookingAccount(true), { wrapper });
    await waitFor(() => expect(auth.authCallback).toBeTypeOf("function"));

    act(() => auth.authCallback?.("SIGNED_OUT", null));
    await waitFor(() => expect(result.current.mode).toBe("guest"));

    await act(async () => {
      lookup.resolve({ data: { session: { access_token: "stale" } }, error: null });
      await lookup.promise;
    });

    expect(result.current.mode).toBe("guest");
    expect(getMyAccount).not.toHaveBeenCalled();
  });
});
