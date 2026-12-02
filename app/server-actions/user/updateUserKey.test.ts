import { updateUserKey } from "./updateUserKey";

describe("updateUserKey", () => {
  it("is a no-op because Supabase Auth owns user identity", async () => {
    expect(updateUserKey.length).toBe(0);
    await expect(updateUserKey()).resolves.toEqual({
      success: true,
      message: "No key migration is required with Supabase Auth.",
    });
  });
});
