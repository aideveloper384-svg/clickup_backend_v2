import { canUpdateDocBody, docMatchesSearch, privateDocVisible } from "@/lib/docs/access";

describe("docs access", () => {
  it("hides a private doc from a second user and blocks a comment grant from saving the body", () => {
    expect(privateDocVisible("outsider", "owner", [])).toBe(false);
    expect(privateDocVisible("owner", "owner", [])).toBe(true);
    expect(privateDocVisible("reader", "owner", ["reader"])).toBe(true);
    expect(canUpdateDocBody("comment")).toBe(false);
    expect(canUpdateDocBody("view")).toBe(false);
    expect(canUpdateDocBody("edit")).toBe(true);
    expect(docMatchesSearch("Launch notes", ["agenda text"], "launch")).toBe(true);
    expect(docMatchesSearch("Launch notes", ["agenda text"], "missing")).toBe(false);
  });
});
