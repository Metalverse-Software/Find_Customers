import { describe, expect, it } from "vitest";
import { formatDate, formatNumber, withLocative } from "@/lib/tr/format";

describe("withLocative", () => {
  it.each([
    [1, "1'de"], [2, "2'de"], [3, "3'te"], [4, "4'te"], [5, "5'te"], [6, "6'da"], [7, "7'de"], [8, "8'de"], [9, "9'da"],
    [10, "10'da"], [20, "20'de"], [30, "30'da"], [40, "40'ta"], [60, "60'ta"], [70, "70'te"], [100, "100'de"], [1000, "1000'de"], [0, "0'da"],
  ])("%i → %s", (n, expected) => expect(withLocative(n)).toBe(expected));
});

describe("Türkçe biçimler", () => {
  it("tarih gg.aa.yyyy ve İstanbul saatiyle", () => {
    expect(formatDate(new Date("2026-12-19T22:30:00Z"))).toBe("20.12.2026");
  });
  it("binlik ayırıcı nokta", () => {
    expect(formatNumber(12345.5)).toBe("12.345,5");
  });
});
