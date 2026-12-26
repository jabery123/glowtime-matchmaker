import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Session = null | { access_token: string };
const auth = vi.hoisted(() => ({
  session: null as null | { access_token: string },
  callback: null as null | ((event: string, session: null | { access_token: string }) => void),
  getSession: vi.fn(),
  getUser: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
}));
const oauth = vi.hoisted(() => vi.fn());
const saveProfile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/registration.functions", () => ({ updateMyProfile: saveProfile }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => auth.getSession(),
      getUser: () => auth.getUser(),
      resetPasswordForEmail: (...a: unknown[]) => auth.resetPasswordForEmail(...a),
      updateUser: (...a: unknown[]) => auth.updateUser(...a),
      signInWithPassword: (...a: unknown[]) => auth.signInWithPassword(...a),
      signUp: (...a: unknown[]) => auth.signUp(...a),
      signOut: (...a: unknown[]) => auth.signOut(...a),
      onAuthStateChange: (cb: (event: string, session: Session) => void) => {
        auth.callback = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: oauth } } }));
vi.mock("@lovable.dev/cloud-auth-js/react", () => ({ LovableMark: () => null }));
// Pages render outside a router here: links become plain anchors, navigation is recorded.
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const real = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...real,
    Link: ({
      to,
      children,
      className,
    }: {
      to: string;
      children: ReactNode;
      className?: string;
    }) => (
      <a href={to} className={className}>
        {children}
      </a>
    ),
    useNavigate: () => navigate,
  };
});

import { ChangePasswordForm } from "@/components/account/ChangePasswordForm";
import {
  RESET_SENT,
  changePassword,
  completePasswordRecovery,
  requestPasswordReset,
  type PasswordAuth,
} from "@/lib/password-actions";
import { checkNewPassword, isRecoverySession, readRecoveryLink } from "@/lib/password-rules";
import { Route as AuthRoute } from "@/routes/auth";
import { ForgotPasswordPage } from "@/routes/auth_.forgot";
import { ResetPasswordPage } from "@/routes/auth_.reset";
import { routeTree } from "@/routeTree.gen";

const ok = { error: null };
type FakeAuth = PasswordAuth & { [K in keyof PasswordAuth]: ReturnType<typeof vi.fn> };
function fakeAuth(): FakeAuth {
  return {
    resetPasswordForEmail: vi.fn().mockResolvedValue(ok),
    updateUser: vi.fn().mockResolvedValue(ok),
    signInWithPassword: vi.fn().mockResolvedValue(ok),
    signOut: vi.fn().mockResolvedValue(ok),
  };
}

/** An unsigned stand-in for a Supabase access token with the given sign-in method. */
function token(method: string, secondsAgo = 0): string {
  const claims = { amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - secondsAgo }] };
  const b64 = btoa(JSON.stringify(claims))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `header.${b64}.signature`;
}

function setUrl(path: string) {
  window.history.replaceState(null, "", path);
}

beforeEach(() => {
  for (const fn of [
    auth.getSession,
    auth.getUser,
    auth.resetPasswordForEmail,
    auth.updateUser,
    auth.signInWithPassword,
    auth.signUp,
    auth.signOut,
    oauth,
    navigate,
  ])
    fn.mockReset();
  auth.session = null;
  auth.callback = null;
  auth.getSession.mockImplementation(() =>
    Promise.resolve({ data: { session: auth.session }, error: null }),
  );
  auth.getUser.mockResolvedValue({
    data: { user: { app_metadata: { providers: ["email"] }, identities: [] } },
  });
  for (const fn of [
    auth.resetPasswordForEmail,
    auth.updateUser,
    auth.signInWithPassword,
    auth.signOut,
  ])
    fn.mockResolvedValue(ok);
  oauth.mockResolvedValue({ redirected: true });
  setUrl("/");
});

describe("password reset request", () => {
  it("sends the reset link to the reset page and shows a neutral message", async () => {
    const a = fakeAuth();
    const r = await requestPasswordReset(a, "  sara@example.com ", "https://x.test/auth/reset");
    expect(r).toEqual({ ok: true, message: RESET_SENT });
    expect(a.resetPasswordForEmail).toHaveBeenCalledWith("sara@example.com", {
      redirectTo: "https://x.test/auth/reset",
    });
  });

  it("refuses an invalid email without calling Supabase", async () => {
    const a = fakeAuth();
    const r = await requestPasswordReset(a, "not-an-email", "https://x.test/auth/reset");
    expect(r.ok).toBe(false);
    expect(r.message).toContain("ایمیل");
    expect(a.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("answers the same for an unknown account, a failed send and a per-account wait", async () => {
    const replies = [
      ok, // Supabase answers success for an email with no account
      { error: { message: "Error sending recovery email" } },
      { error: { message: "For security purposes, you can only request this after 42 seconds." } },
      { error: { message: "User not found" } },
    ];
    for (const reply of replies) {
      const a = fakeAuth();
      a.resetPasswordForEmail.mockResolvedValue(reply);
      vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await requestPasswordReset(a, "nobody@example.com", "u")).toEqual({
        ok: true,
        message: RESET_SENT,
      });
    }
  });

  it("reports the project-wide email limit and a network failure", async () => {
    const a = fakeAuth();
    a.resetPasswordForEmail.mockResolvedValue({ error: { message: "email rate limit exceeded" } });
    expect((await requestPasswordReset(a, "s@example.com", "u")).ok).toBe(false);
    a.resetPasswordForEmail.mockRejectedValue(new TypeError("Failed to fetch"));
    const r = await requestPasswordReset(a, "s@example.com", "u");
    expect(r.ok).toBe(false);
    expect(r.message).toContain("اینترنت");
  });

  it("the forgot page shows the neutral message after sending", async () => {
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText("ایمیل"), { target: { value: "sara@example.com" } });
    fireEvent.click(screen.getByText("فرستادن لینک"));
    expect(await screen.findByRole("status")).toHaveTextContent("اگر حسابی با این ایمیل");
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("sara@example.com", {
      redirectTo: `${window.location.origin}/auth/reset`,
    });
  });
});

describe("recovery link", () => {
  it("reads recovery, expired, invalid and plain addresses", () => {
    expect(readRecoveryLink("https://x.test/auth/reset#access_token=a&type=recovery")).toBe(
      "recovery",
    );
    expect(readRecoveryLink("https://x.test/auth/reset?code=abc")).toBe("recovery");
    expect(
      readRecoveryLink(
        "https://x.test/auth/reset#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      ),
    ).toBe("expired");
    expect(readRecoveryLink("https://x.test/auth/reset?error=invalid_request")).toBe("invalid");
    expect(readRecoveryLink("https://x.test/auth/reset#access_token=a&type=signup")).toBe("none");
    expect(readRecoveryLink("https://x.test/auth/reset")).toBe("none");
  });

  it("an expired link shows the expired message and no form", async () => {
    setUrl("/auth/reset#error=access_denied&error_code=otp_expired");
    render(<ResetPasswordPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("منقضی");
    expect(screen.queryByLabelText("رمز عبور جدید")).toBeNull();
    expect(auth.getSession).not.toHaveBeenCalled();
  });

  it("opening the page without a link (even while signed in) is refused", async () => {
    auth.session = { access_token: "normal-session" };
    setUrl("/auth/reset");
    render(<ResetPasswordPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("معتبر نیست");
    expect(screen.queryByLabelText("رمز عبور جدید")).toBeNull();
  });

  it("a recovery link without a session (already used or bad token) is refused", async () => {
    setUrl("/auth/reset#access_token=used&type=recovery");
    render(<ResetPasswordPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("معتبر نیست");
  });

  it("a forged recovery address cannot reuse an ordinary signed-in session", async () => {
    auth.session = { access_token: token("password") };
    setUrl("/auth/reset#access_token=forged&type=recovery");
    render(<ResetPasswordPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("معتبر نیست");
    expect(screen.queryByLabelText("رمز عبور جدید")).toBeNull();
  });

  it("only a fresh recovery token counts as coming from the email link", () => {
    const now = Math.floor(Date.now() / 1000);
    expect(isRecoverySession(token("recovery"), now)).toBe(true);
    expect(isRecoverySession(token("recovery", 2 * 60 * 60), now)).toBe(false);
    expect(isRecoverySession(token("password"), now)).toBe(false);
    expect(isRecoverySession(token("oauth"), now)).toBe(false);
    expect(isRecoverySession("not-a-jwt", now)).toBe(false);
    expect(isRecoverySession(undefined, now)).toBe(false);
  });

  it("a bogus PKCE code cannot reuse an ordinary signed-in session for password reset", async () => {
    auth.session = { access_token: "ordinary-session" };
    setUrl("/auth/reset?code=bogus");
    render(<ResetPasswordPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("معتبر نیست");
    expect(screen.queryByLabelText("رمز عبور جدید")).toBeNull();
  });
});

describe("setting the new password", () => {
  it("checks length and the repeat", () => {
    expect(checkNewPassword("", "")).toContain("وارد کنید");
    expect(checkNewPassword("short", "short")).toContain("دست‌کم");
    expect(checkNewPassword("a".repeat(73), "a".repeat(73))).toContain("بلند");
    expect(checkNewPassword("longenough1", "longenough2")).toContain("یکسان نیستند");
    expect(checkNewPassword("longenough1", "longenough1")).toBeNull();
  });

  it("a mismatched repeat never reaches Supabase", async () => {
    const a = fakeAuth();
    const r = await completePasswordRecovery(a, "longenough1", "longenough2");
    expect(r.ok).toBe(false);
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("saves the password, then signs out everywhere", async () => {
    const a = fakeAuth();
    const r = await completePasswordRecovery(a, "longenough1", "longenough1");
    expect(r.ok).toBe(true);
    expect(a.updateUser).toHaveBeenCalledWith({ password: "longenough1" });
    expect(a.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("explains Supabase refusals in Persian and keeps the session", async () => {
    const a = fakeAuth();
    a.updateUser.mockResolvedValue({
      error: { message: "New password should be different from the old password." },
    });
    const r = await completePasswordRecovery(a, "longenough1", "longenough1");
    expect(r).toEqual({ ok: false, message: "رمز جدید باید با رمز قبلی فرق داشته باشد." });
    expect(a.signOut).not.toHaveBeenCalled();
  });

  it("does not claim global sessions were revoked when Supabase reports a sign-out error", async () => {
    const a = fakeAuth();
    a.signOut.mockResolvedValue({ error: { message: "network failure" } });
    const r = await completePasswordRecovery(a, "longenough1", "longenough1");
    expect(r.ok).toBe(true);
    expect(r.message).toContain("خروج از همه دستگاه‌ها کامل نشد");
  });

  it("the reset page sets the password from a recovery link and sends the user to sign in", async () => {
    auth.session = { access_token: token("recovery") };
    setUrl("/auth/reset#access_token=recovery&type=recovery");
    render(<ResetPasswordPage />);
    const pw = await screen.findByLabelText("رمز عبور جدید");
    fireEvent.change(pw, { target: { value: "newpassword1" } });
    fireEvent.change(screen.getByLabelText("تکرار رمز عبور جدید"), {
      target: { value: "newpassword2" },
    });
    fireEvent.click(screen.getByText("ذخیره رمز جدید"));
    expect(await screen.findByRole("alert")).toHaveTextContent("یکسان نیستند");
    expect(auth.updateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("تکرار رمز عبور جدید"), {
      target: { value: "newpassword1" },
    });
    fireEvent.click(screen.getByText("ذخیره رمز جدید"));
    expect(await screen.findByText("رمز عبور شما تغییر کرد")).toBeTruthy();
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "newpassword1" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(screen.getByText("ورود با رمز جدید").closest("a")).toHaveAttribute("href", "/auth");
  });

  it("a PASSWORD_RECOVERY event opens the form even after the address bar was cleared", async () => {
    auth.session = null;
    setUrl("/auth/reset");
    render(<ResetPasswordPage />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    auth.callback?.("PASSWORD_RECOVERY", { access_token: "recovery" });
    expect(await screen.findByLabelText("رمز عبور جدید")).toBeTruthy();
  });
});

describe("changing the password from the account", () => {
  it("checks the current password, saves the new one and signs out other devices", async () => {
    const a = fakeAuth();
    const r = await changePassword(
      a,
      { email: "s@example.com" },
      "oldpassword",
      "newpassword1",
      "newpassword1",
    );
    expect(r.ok).toBe(true);
    expect(a.signInWithPassword).toHaveBeenCalledWith({
      email: "s@example.com",
      password: "oldpassword",
    });
    expect(a.updateUser).toHaveBeenCalledWith({ password: "newpassword1" });
    expect(a.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("a wrong current password changes nothing", async () => {
    const a = fakeAuth();
    a.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    const r = await changePassword(
      a,
      { email: "s@example.com" },
      "wrong",
      "newpassword1",
      "newpassword1",
    );
    expect(r).toEqual({ ok: false, message: "رمز فعلی درست نیست." });
    expect(a.updateUser).not.toHaveBeenCalled();
    expect(a.signOut).not.toHaveBeenCalled();
  });

  it("refuses a missing current password, a mismatch and the same password", async () => {
    const a = fakeAuth();
    expect(
      (await changePassword(a, { email: "e@x.io" }, "", "newpassword1", "newpassword1")).message,
    ).toContain("رمز فعلی");
    expect(
      (await changePassword(a, { email: "e@x.io" }, "oldpassword", "newpassword1", "other"))
        .message,
    ).toContain("یکسان نیستند");
    expect(
      (await changePassword(a, { email: "e@x.io" }, "samepassword", "samepassword", "samepassword"))
        .message,
    ).toContain("فرق");
    expect(a.signInWithPassword).not.toHaveBeenCalled();
  });

  it("an expired session is explained in Persian", async () => {
    const a = fakeAuth();
    a.updateUser.mockResolvedValue({ error: { message: "Auth session missing!" } });
    const r = await changePassword(
      a,
      { email: "e@x.io" },
      "oldpassword",
      "newpassword1",
      "newpassword1",
    );
    expect(r.message).toContain("دوباره وارد شوید");
  });

  it("checks the current password of a mobile account with its mobile", async () => {
    const a = fakeAuth();
    const r = await changePassword(
      a,
      { phone: "+989121234567" },
      "oldpassword",
      "newpassword1",
      "newpassword1",
    );
    expect(r.ok).toBe(true);
    expect(a.signInWithPassword).toHaveBeenCalledWith({
      phone: "+989121234567",
      password: "oldpassword",
    });
  });

  it("reports when signing out other devices fails after the password changed", async () => {
    const a = fakeAuth();
    a.signOut.mockResolvedValue({ error: { message: "network failure" } });
    const r = await changePassword(
      a,
      { email: "s@example.com" },
      "oldpassword",
      "newpassword1",
      "newpassword1",
    );
    expect(r.ok).toBe(true);
    expect(r.message).toContain("بستن نشست دستگاه‌های دیگر کامل نشد");
  });

  it("the account form changes the password", async () => {
    render(<ChangePasswordForm email="sara@example.com" phone={null} />);
    fireEvent.change(await screen.findByLabelText("رمز فعلی"), {
      target: { value: "oldpassword" },
    });
    fireEvent.change(screen.getByLabelText("رمز جدید"), { target: { value: "newpassword1" } });
    fireEvent.change(screen.getByLabelText("تکرار رمز جدید"), {
      target: { value: "newpassword1" },
    });
    fireEvent.click(screen.getByText("تغییر رمز"));
    expect(await screen.findByRole("status")).toHaveTextContent("رمز عبور تغییر کرد");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("a Google-only account is pointed to the email link instead", async () => {
    auth.getUser.mockResolvedValue({
      data: {
        user: { app_metadata: { providers: ["google"] }, identities: [{ provider: "google" }] },
      },
    });
    render(<ChangePasswordForm email="sara@example.com" phone={null} />);
    expect(await screen.findByText(/با گوگل یا Lovable وارد می‌شوید/)).toBeTruthy();
    expect(screen.queryByLabelText("رمز فعلی")).toBeNull();
  });
});

describe("existing sign-in and sign-up still work", () => {
  const AuthPage = AuthRoute.options.component as () => ReactNode;

  it("routes /auth, /auth/forgot and /auth/reset to their pages", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/auth").at(-1)?.routeId).toBe("/auth");
    expect(router.matchRoutes("/auth/forgot").at(-1)?.routeId).toBe("/auth_/forgot");
    expect(router.matchRoutes("/auth/reset").at(-1)?.routeId).toBe("/auth_/reset");
  });

  it("signs in with mobile and password (any digit form), then opens the panel", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    render(<AuthPage />);
    expect(screen.getByText("رمز عبور را فراموش کرده‌اید؟").closest("a")).toHaveAttribute(
      "href",
      "/auth/forgot",
    );
    fireEvent.change(screen.getByLabelText("شماره موبایل"), { target: { value: "۰۹۱۲ ۱۲۳ ۴۵۶۷" } });
    fireEvent.change(screen.getByLabelText("رمز عبور"), { target: { value: "password12" } });
    fireEvent.click(screen.getAllByText("ورود").at(-1)!);
    await waitFor(() =>
      expect(auth.signInWithPassword).toHaveBeenCalledWith({
        phone: "+989121234567",
        password: "password12",
      }),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/panel",
        search: { landing: 1 },
        replace: true,
      }),
    );
  });

  it("explains a wrong password and an invalid number in Persian", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    render(<AuthPage />);
    fireEvent.change(screen.getByLabelText("شماره موبایل"), { target: { value: "12345" } });
    fireEvent.change(screen.getByLabelText("رمز عبور"), { target: { value: "password12" } });
    fireEvent.click(screen.getAllByText("ورود").at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("شماره موبایل باید");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("شماره موبایل"), { target: { value: "09121234567" } });
    fireEvent.click(screen.getAllByText("ورود").at(-1)!);
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("شماره موبایل یا رمز عبور درست نیست"),
    );
  });

  it("signs up with mobile, name and password at once and saves the profile", async () => {
    auth.signUp.mockResolvedValue({ data: { session: { access_token: "t" } }, error: null });
    saveProfile.mockResolvedValue({ ok: true });
    render(<AuthPage />);
    fireEvent.click(screen.getAllByText("ساخت حساب")[0]!);
    expect(screen.queryByText("رمز عبور را فراموش کرده‌اید؟")).toBeNull();
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی"), {
      target: { value: "سارا رضایی" },
    });
    fireEvent.change(screen.getByLabelText("شماره موبایل"), {
      target: { value: "+98 912 765 4321" },
    });
    fireEvent.change(screen.getByLabelText("رمز عبور"), { target: { value: "password12" } });
    fireEvent.click(screen.getByText("ساخت حساب و ورود"));
    await waitFor(() =>
      expect(auth.signUp).toHaveBeenCalledWith({
        phone: "+989127654321",
        password: "password12",
        options: { data: { full_name: "سارا رضایی" } },
      }),
    );
    await waitFor(() =>
      expect(saveProfile).toHaveBeenCalledWith({
        data: { fullName: "سارا رضایی", phone: "09127654321" },
      }),
    );
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({
        to: "/panel",
        search: { landing: 1 },
        replace: true,
      }),
    );
  });

  it("a number that already has an account is told to sign in", async () => {
    saveProfile.mockReset();
    auth.signUp.mockResolvedValue({
      data: { session: null },
      error: { message: "User already registered" },
    });
    render(<AuthPage />);
    fireEvent.click(screen.getAllByText("ساخت حساب")[0]!);
    fireEvent.change(screen.getByLabelText("نام و نام خانوادگی"), {
      target: { value: "سارا رضایی" },
    });
    fireEvent.change(screen.getByLabelText("شماره موبایل"), { target: { value: "09127654321" } });
    fireEvent.change(screen.getByLabelText("رمز عبور"), { target: { value: "password12" } });
    fireEvent.click(screen.getByText("ساخت حساب و ورود"));
    expect(await screen.findByRole("alert")).toHaveTextContent("قبلاً حساب ساخته شده");
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("older accounts still sign in with email, Google and Lovable", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    render(<AuthPage />);
    fireEvent.change(screen.getByPlaceholderText("ایمیل"), { target: { value: "s@example.com" } });
    fireEvent.change(document.getElementById("email-password")!, {
      target: { value: "password12" },
    });
    fireEvent.click(screen.getByText("ورود با ایمیل"));
    await waitFor(() =>
      expect(auth.signInWithPassword).toHaveBeenCalledWith({
        email: "s@example.com",
        password: "password12",
      }),
    );
    fireEvent.click(screen.getByText("ادامه با گوگل"));
    await waitFor(() =>
      expect(oauth).toHaveBeenCalledWith("google", {
        redirect_uri: `${window.location.origin}/auth`,
      }),
    );
    fireEvent.click(screen.getByText("ادامه با Lovable"));
    await waitFor(() => expect(oauth).toHaveBeenCalledWith("lovable", expect.anything()));
  });
});
