import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WindowsEditor } from "@/components/panel/ScheduleParts";
import { routeTree } from "@/routeTree.gen";

describe("staff routes", () => {
  it("match the staff page and a specialist's workspace", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes("/panel/negar/staff").at(-1)?.routeId).toBe(
      "/_authenticated/panel/$slug_/staff",
    );
    expect(
      router.matchRoutes("/panel/negar/specialist/d0000000-0000-0000-0000-000000000001").at(-1)
        ?.routeId,
    ).toBe("/_authenticated/panel/$slug_/specialist/$specialistId");
  });
});

describe("WindowsEditor", () => {
  it("saves windows typed with Persian digits, sorted", () => {
    const onSave = vi.fn();
    render(
      <WindowsEditor
        initial={[
          { start: 900, end: 1200 },
          { start: 540, end: 780 },
        ]}
        disabled={false}
        saving={false}
        onSave={onSave}
      />,
    );
    const starts = screen.getAllByLabelText("ساعت شروع");
    fireEvent.change(starts[0]!, { target: { value: "۱۵:۰۰" } });
    fireEvent.click(screen.getByText("ذخیره"));
    expect(onSave).toHaveBeenCalledWith([
      { start: 540, end: 780 },
      { start: 900, end: 1200 },
    ]);
  });

  it("refuses overlapping windows", () => {
    const onSave = vi.fn();
    render(
      <WindowsEditor
        initial={[
          { start: 540, end: 800 },
          { start: 780, end: 900 },
        ]}
        disabled={false}
        saving={false}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByText("ذخیره"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("روی هم");
  });
});
