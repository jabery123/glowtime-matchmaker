import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
  signInWithPassword: vi.fn(),
  setSession: vi.fn(),
  signOut: vi.fn(),
}));
const server = vi.hoisted(() => ({
  startMobileSignUp: vi.fn(),
  startMobileRecovery: vi.fn(),
  confirmMobileCode: vi.fn(),
  signInAsAdmin: vi.fn(),
  checkLegacySignIn: vi.fn(),
  startMobileLink: vi.fn(),
  confirmMobileLink: vi.fn(),
  getAdminAccess: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: () => auth.getSession(),
      getUser: () => auth.getUser(),
      updateUser: (...a: unknown[]) => auth.updateUser(...a),
      signInWithPassword: (...a: unknown[]) => auth.signInWithPassword(...a),
      setSession: (...a: unknown[]) => auth.setSession(...a),
      signOut: (...a: unknown[]) => auth.signOut(...a),
    },
  },
}));
vi.mock("@/lib/account.functions", () => server);
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: vi.fn() } } }));
vi.mock("@lovable.dev/cloud-auth-js/react", () => ({ LovableMark: () => null }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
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
  changePassword,
  completePasswordRecovery,
  type PasswordAuth,
} from "@/lib/password-actions";
import { checkNewPassword } from "@/lib/password-rules";
import { AdminLoginPage } from "@/routes/admin.login";
import { Route as AuthRoute } from "@/routes/auth";
import { ForgotPasswordPage } from "@/routes/auth_.forgot";
import { LegacySignInPage } from "@/routes/auth_.legacy";
import { ResetPasswordPage } from "@/routes/auth_.reset";
import { VerifyMobilePage } from "@/routes/auth_.verify-mobile";
import { routeTree } from "@/routeTree.gen";

const ok = { error: null };
const SESSION = { access_token: "a.b.c", refresh_token: "r" };
const AuthPage = AuthRoute.options.component as () => ReactNode;
type FakeAuth = PasswordAuth & { [K in keyof PasswordAuth]: ReturnType<typeof vi.fn> };
function fakeAuth(): FakeAuth {
  return {
    updateUser: vi.fn().mockResolvedValue(ok),
    signInWithPassword: vi.fn().mockResolvedValue(ok),
    signOut: vi.fn().mockResolvedValue(ok),
  };
}
const fill = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  for (const fn of [...Object.values(auth), ...Object.values(server), navigate]) fn.mockReset();
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  for (const fn of [auth.updateUser, auth.signInWithPassword, auth.setSession, auth.signOut])
    fn.mockResolvedValue(ok);
});

describe("routes", () => {
  it("has the mobile sign-in, recovery, older-account move and admin sign-in pages", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const id = (path: string) => router.matchRoutes(path).at(-1)?.routeId;
    expect(id("/auth")).toBe("/auth");
    expect(id("/auth/forgot")).toBe("/auth_/forgot");
    expect(id("/auth/reset")).toBe("/auth_/reset");
    expect(id("/auth/legacy")).toBe("/auth_/legacy");
    expect(id("/auth/verify-mobile")).toBe("/auth_/verify-mobile");
    expect(id("/admin/login")).toBe("/admin/login");
    expect(id("/admin")).toBe("/_authenticated/admin/");
  });
});

describe("sign-in page: mobile only", () => {
  it("offers no email, Google or Lovable sign-in, only the move for older accounts", () => {
    render(<AuthPage />);
    expect(screen.queryByPlaceholderText("ایمیل")).toBeNull();
    expect(screen.queryByText(/گوگل$|ادامه با گوگل|ادامه با Lovable/)).toBeNull();
    expect(document.querySelector('input[type="email"]')).toBeNull();
    expect(screen.getByText(/انتقال به موبایل/).closest("a")).toHaveAttribute(
      "href",
      "/auth/legacy",
    );
  });

  it("signs in with mobile + password (Persian digits) and opens the panel", async () => {
    render(<AuthPage />);
    fill("شماره موبایل", "۰۹۱۲ ۱۲۳ ۴۵۶۷");
    fill("رمز عبور", "password12");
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

  it("an account whose number was never verified cannot sign in", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Phone not confirmed" } });
    render(<AuthPage />);
    fill("شماره موبایل", "09121234567");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getAllByText("ورود").at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("هنوز تأیید نشده");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("sign-up sends a code, and only the verified code signs the account in", async () => {
    server.startMobileSignUp.mockResolvedValue({ ok: true });
    server.confirmMobileCode
      .mockResolvedValueOnce({ ok: false, reason: "wrong_code", left: 4 })
      .mockResolvedValueOnce({ ok: true, session: SESSION });
    render(<AuthPage />);
    fireEvent.click(screen.getAllByText("ساخت حساب")[0]!);
    fill("شماره موبایل", "+98 912 765 4321");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("دریافت کد تأیید"));
    await waitFor(() =>
      expect(server.startMobileSignUp).toHaveBeenCalledWith({
        data: { phone: "09127654321", password: "password12", fullName: "" },
      }),
    );
    fill("کد تأیید", "000000");
    fireEvent.click(screen.getByText("تأیید کد"));
    expect(await screen.findByRole("alert")).toHaveTextContent("کد درست نیست");
    expect(auth.setSession).not.toHaveBeenCalled();
    fill("کد تأیید", "۱۲۳۴۵۶");
    fireEvent.click(screen.getByText("تأیید کد"));
    await waitFor(() => expect(auth.setSession).toHaveBeenCalledWith(SESSION));
    expect(server.confirmMobileCode).toHaveBeenLastCalledWith({
      data: { phone: "09127654321", code: "۱۲۳۴۵۶", purpose: "signup" },
    });
    await waitFor(() => expect(navigate).toHaveBeenCalled());
  });

  it("a number that already has an account is told to sign in or recover", async () => {
    server.startMobileSignUp.mockResolvedValue({ ok: false, reason: "taken" });
    render(<AuthPage />);
    fireEvent.click(screen.getAllByText("ساخت حساب")[0]!);
    fill("شماره موبایل", "09127654321");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("دریافت کد تأیید"));
    expect(await screen.findByRole("alert")).toHaveTextContent("قبلاً به حسابی وصل شده");
    expect(screen.queryByLabelText("کد تأیید")).toBeNull();
  });
});

describe("password recovery by mobile code", () => {
  it("number, code, new password; then every session is signed out", async () => {
    server.startMobileRecovery.mockResolvedValue({ ok: true });
    server.confirmMobileCode.mockResolvedValue({ ok: true, session: SESSION });
    render(<ForgotPasswordPage />);
    expect(document.querySelector('input[type="email"]')).toBeNull();
    fill("شماره موبایل", "09121234567");
    fireEvent.click(screen.getByText("ارسال کد"));
    fill(await screen.findByLabelText("کد تأیید").then(() => "کد تأیید"), "123456");
    fireEvent.click(screen.getByText("تأیید کد"));
    await waitFor(() =>
      expect(server.confirmMobileCode).toHaveBeenCalledWith({
        data: { phone: "09121234567", code: "123456", purpose: "recovery" },
      }),
    );
    fill(await screen.findByLabelText("رمز جدید").then(() => "رمز جدید"), "newpassword1");
    fill("تکرار رمز جدید", "newpassword1");
    fireEvent.click(screen.getByText("ذخیره رمز جدید"));
    expect(await screen.findByText(/همه نشست‌های قبلی بسته شد/)).toBeTruthy();
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "newpassword1" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("a locked number is explained and no session is made", async () => {
    server.startMobileRecovery.mockResolvedValue({ ok: true });
    server.confirmMobileCode.mockResolvedValue({ ok: false, reason: "locked", seconds: 900 });
    render(<ForgotPasswordPage />);
    fill("شماره موبایل", "09121234567");
    fireEvent.click(screen.getByText("ارسال کد"));
    fill(await screen.findByLabelText("کد تأیید").then(() => "کد تأیید"), "123456");
    fireEvent.click(screen.getByText("تأیید کد"));
    expect(await screen.findByRole("alert")).toHaveTextContent("قفل");
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it("old email recovery links only point to the mobile recovery", () => {
    render(<ResetPasswordPage />);
    expect(screen.getByText("بازیابی رمز با موبایل", { selector: "a" })).toHaveAttribute(
      "href",
      "/auth/forgot",
    );
    expect(screen.queryByLabelText(/رمز/)).toBeNull();
  });

  it("completePasswordRecovery checks the repeat, saves, signs out everywhere", async () => {
    const a = fakeAuth();
    expect((await completePasswordRecovery(a, "longenough1", "longenough2")).ok).toBe(false);
    expect(a.updateUser).not.toHaveBeenCalled();
    expect((await completePasswordRecovery(a, "longenough1", "longenough1")).ok).toBe(true);
    expect(a.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(checkNewPassword("short", "short")).toContain("دست‌کم");
  });
});

describe("changing the password from the account", () => {
  it("checks the current password with the mobile, saves, signs out other devices", async () => {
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
    expect(a.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("a wrong current password changes nothing", async () => {
    const a = fakeAuth();
    a.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    const r = await changePassword(
      a,
      { phone: "+989121234567" },
      "x",
      "newpassword1",
      "newpassword1",
    );
    expect(r).toEqual({ ok: false, message: "رمز فعلی درست نیست." });
    expect(a.updateUser).not.toHaveBeenCalled();
  });

  it("the account form uses the sign-in mobile", async () => {
    render(<ChangePasswordForm phone="09121234567" />);
    fill("رمز فعلی", "oldpassword");
    fill("رمز جدید", "newpassword1");
    fill("تکرار رمز جدید", "newpassword1");
    fireEvent.click(screen.getByText("تغییر رمز"));
    await waitFor(() =>
      expect(auth.signInWithPassword).toHaveBeenCalledWith({
        phone: "+989121234567",
        password: "oldpassword",
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("رمز عبور تغییر کرد");
  });
});

describe("central admin sign-in", () => {
  it("the password and the admin right are checked on the server; no session for a non-admin", async () => {
    server.signInAsAdmin.mockResolvedValue({ ok: false, reason: "not_admin" });
    render(<AdminLoginPage />);
    fill("شماره موبایل", "09121234567");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("ورود", { selector: "button" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("دسترسی مدیر مرکزی ندارد");
    expect(server.signInAsAdmin).toHaveBeenCalledWith({
      data: { phone: "09121234567", password: "password12" },
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("a wrong password and a lock read differently", async () => {
    server.signInAsAdmin.mockResolvedValueOnce({ ok: false, reason: "invalid" });
    render(<AdminLoginPage />);
    fill("شماره موبایل", "09121234567");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("ورود", { selector: "button" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("رمز عبور درست نیست");
    server.signInAsAdmin.mockResolvedValueOnce({ ok: false, reason: "locked", seconds: 840 });
    fireEvent.click(screen.getByText("ورود", { selector: "button" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("۱۴ دقیقه بسته است"));
  });

  it("a platform admin gets the server's session and goes to the admin pages", async () => {
    server.signInAsAdmin.mockResolvedValue({ ok: true, session: SESSION });
    render(<AdminLoginPage />);
    fill("شماره موبایل", "09121234567");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("ورود", { selector: "button" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/admin", replace: true }));
    expect(auth.setSession).toHaveBeenCalledWith(SESSION);
  });
});

describe("older accounts: sign-in only to move", () => {
  it("an account that already moved is signed out again with a pointer to the mobile sign-in", async () => {
    server.checkLegacySignIn.mockResolvedValue({ ok: false, reason: "moved" });
    render(<LegacySignInPage />);
    fill("ایمیل حساب قدیمی", "old@example.com");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("ورود و انتقال به موبایل"));
    expect(await screen.findByRole("alert")).toHaveTextContent("قبلاً به موبایل منتقل شده");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("an older account that has not moved continues to the mobile step", async () => {
    server.checkLegacySignIn.mockResolvedValue({ ok: true });
    render(<LegacySignInPage />);
    fill("ایمیل حساب قدیمی", "old@example.com");
    fill("رمز عبور", "password12");
    fireEvent.click(screen.getByText("ورود و انتقال به موبایل"));
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith({ to: "/auth/verify-mobile", replace: true }),
    );
  });

  it("a new OAuth account landing on the mobile step is refused and signed out", async () => {
    auth.getUser.mockResolvedValue({
      data: { user: { id: "new", phone: "", phone_confirmed_at: null } },
    });
    server.checkLegacySignIn.mockResolvedValue({ ok: false, reason: "not_legacy" });
    render(<VerifyMobilePage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ساخت حساب با ایمیل، گوگل یا Lovable ممکن نیست",
    );
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(screen.queryByLabelText("شماره موبایل")).toBeNull();
  });
});
