import { describe, expect, it } from "vitest";
import { backTo, fromToday, TODAY_BACK } from "@/lib/nav";

const hub = { href: "/progress", label: "Progress" };
describe("back links (nav)", () => {
  it("goes back to Today only for the fixed value", () => {
    expect(backTo("today", hub)).toEqual(TODAY_BACK);
    for (const v of [undefined, "", "Today", "https://example.invalid", ["today"], "/"]) expect(backTo(v as string, hub)).toEqual(hub);
  });
  it("builds Today links and keeps the other parameters", () => {
    expect(fromToday("/goals")).toBe("/goals?from=today");
    expect(fromToday("/journal", { date: "2026-03-01" })).toBe("/journal?date=2026-03-01&from=today");
    expect(fromToday("/journal", { date: undefined })).toBe("/journal?from=today");
  });
});
