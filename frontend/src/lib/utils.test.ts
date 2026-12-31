import { describe, expect, it } from "vitest";
import { cn, formatMoney } from "./utils";

describe("cn", () => {
  it("joins plain classes", () => {
    expect(cn("flex", "items-center")).toBe("flex items-center");
  });

  it("includes conditional classes and omits false values", () => {
    const hidden = Boolean(0);
    expect(cn("base", hidden && "hidden", { active: true, disabled: false })).toBe("base active");
  });

  it("handles nested class lists", () => {
    expect(cn(["flex", ["gap-2", null]], undefined)).toBe("flex gap-2");
  });

  it("keeps the last conflicting Tailwind utility", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  it("preserves nonconflicting utilities and variants", () => {
    expect(cn("px-2 py-3", "hover:bg-red-500", "hover:bg-blue-500")).toBe(
      "px-2 py-3 hover:bg-blue-500",
    );
  });
});

describe("formatMoney", () => {
  it("formats zero with two decimal places", () => {
    expect(formatMoney(0)).toBe("0.00");
  });

  it("formats positive values with two decimal places", () => {
    expect(formatMoney(12.5)).toBe("12.50");
  });

  it("formats negative values", () => {
    expect(formatMoney(-42.75)).toBe("-42.75");
  });

  it("adds thousands separators", () => {
    expect(formatMoney(1234567.89)).toBe("1,234,567.89");
  });

  it("rounds to two decimal places", () => {
    expect(formatMoney(12.345)).toBe("12.35");
  });
});
