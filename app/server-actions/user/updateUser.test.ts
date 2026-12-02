import { updateUser } from "./updateUser";
import { updateOwnProfile } from "@/lib/supabase/data";
import { Timestamp } from "@/lib/timestamp";
import type { User } from "../types";

jest.mock("@/lib/supabase/data", () => ({
  updateOwnProfile: jest.fn(),
}));

const mockUpdateOwnProfile = jest.mocked(updateOwnProfile);

describe("updateUser", () => {
  const userId = "testUserId";
  const userLastActive = Timestamp.now();
  const userFullName = "John Doe";
  const activeWorkspace = "workspace_123";
  const updatedUser: User = {
    id: userId,
    userId,
    signUpFullName: userFullName,
    signUpEmail: "johndoe@example.com",
    activeWorkspace,
    lastActive: userLastActive,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("updates only the provided fields through the data layer", async () => {
    mockUpdateOwnProfile.mockResolvedValue(updatedUser);

    await expect(
      updateUser(userId, userLastActive, userFullName, activeWorkspace)
    ).resolves.toEqual(updatedUser);
    expect(mockUpdateOwnProfile).toHaveBeenCalledWith({
      userId,
      lastActive: userLastActive,
      fullName: userFullName,
      activeWorkspace,
    });
  });

  it("supports partial updates", async () => {
    await updateUser(userId, undefined, userFullName);
    expect(mockUpdateOwnProfile).toHaveBeenLastCalledWith({
      userId,
      lastActive: undefined,
      fullName: userFullName,
      activeWorkspace: undefined,
    });

    await updateUser(userId, userLastActive);
    expect(mockUpdateOwnProfile).toHaveBeenLastCalledWith({
      userId,
      lastActive: userLastActive,
      fullName: undefined,
      activeWorkspace: undefined,
    });
  });

  it("propagates data-layer errors", async () => {
    mockUpdateOwnProfile.mockRejectedValue(new Error("Mocked error"));
    await expect(updateUser(userId, userLastActive)).rejects.toThrow(
      "Mocked error"
    );
  });
});
