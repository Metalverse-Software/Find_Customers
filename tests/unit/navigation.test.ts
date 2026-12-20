import { describe, expect, it } from "vitest";
import { navForRole } from "@/modules/workspace/navigation";

const hrefs = (role: string) => navForRole(role).map((i) => i.href);

describe("navForRole", () => {
  it("shows everything to owners", () => {
    expect(hrefs("owner")).toHaveLength(12);
  });
  it("hides user management and settings from researchers", () => {
    const h = hrefs("researcher");
    expect(h).toContain("/musteri-bul");
    expect(h).toContain("/disa-aktarimlar");
    expect(h).not.toContain("/kullanicilar");
    expect(h).not.toContain("/ayarlar");
    expect(h).toContain("/csv-listeleri");
    expect(h).not.toContain("/kvkk");
  });
  it("viewers cannot start searches or export", () => {
    const h = hrefs("viewer");
    expect(h).toContain("/musteriler");
    expect(h).not.toContain("/musteri-bul");
    expect(h).not.toContain("/disa-aktarimlar");
    expect(h).not.toContain("/csv-listeleri");
    expect(h).not.toContain("/kullanicilar");
  });
  it("unknown roles see nothing", () => {
    expect(hrefs("member")).toEqual([]);
  });
});
