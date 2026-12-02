import { getUserById } from "./getUserById";
import { getProfileById } from "@/lib/supabase/data";
import { Timestamp } from "@/lib/timestamp";
import type { User } from "../types";

jest.mock("@/lib/supabase/data", () => ({
  getProfileById: jest.fn(),
}));

const mockGetProfileById = jest.mocked(getProfileById);

describe("getUserById", () => {
  const userId = "testUserId";
  const mockUser: User = {
    id: userId,
    userId,
    signUpFullName: "John Doe",
    signUpEmail: "johndoe@example.com",
    activeWorkspace: "workspace123",
    lastActive: Timestamp.now(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("looks up the user by id", async () => {
    mockGetProfileById.mockResolvedValue(mockUser);

    await expect(getUserById(userId)).resolves.toEqual(mockUser);
    expect(mockGetProfileById).toHaveBeenCalledWith(userId);
  });

  it("returns undefined when the user is not visible", async () => {
    mockGetProfileById.mockResolvedValue(undefined);
    await expect(getUserById(userId)).resolves.toBeUndefined();
  });

  it("propagates data-layer errors", async () => {
    mockGetProfileById.mockRejectedValue(new Error("Mocked error"));
    await expect(getUserById(userId)).rejects.toThrow("Mocked error");
  });
});
