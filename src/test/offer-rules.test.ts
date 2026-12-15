import { describe, expect, it } from "vitest";
import { offerProblem, parseWholeNumber } from "@/lib/offer-rules";

describe("parseWholeNumber", () => {
  it("reads Persian digits and thousands separators", () => {
    expect(parseWholeNumber("۲۵۰٬۰۰۰")).toBe(250000);
    expect(parseWholeNumber("1,200,000")).toBe(1200000);
    expect(parseWholeNumber(" 45 ")).toBe(45);
  });
  it("rejects anything that is not a whole number", () => {
    expect(parseWholeNumber("")).toBeNull();
    expect(parseWholeNumber("12.5")).toBeNull();
    expect(parseWholeNumber("-30")).toBeNull();
    expect(parseWholeNumber("abc")).toBeNull();
  });
});

describe("offerProblem", () => {
  it("accepts values inside the limits", () => {
    expect(offerProblem({ duration: 45, cleanup: 0, price: 0 })).toBeNull();
    expect(offerProblem({ duration: 600, cleanup: 120, price: 350000 })).toBeNull();
  });
  it("names the field that is out of range", () => {
    expect(offerProblem({ duration: 0, cleanup: 0, price: 100 })).toBe("duration");
    expect(offerProblem({ duration: 601, cleanup: 0, price: 100 })).toBe("duration");
    expect(offerProblem({ duration: 30, cleanup: 121, price: 100 })).toBe("cleanup");
    expect(offerProblem({ duration: 30, cleanup: 0, price: -1 })).toBe("price");
    expect(offerProblem({ duration: 30.5, cleanup: 0, price: 100 })).toBe("duration");
  });
});
