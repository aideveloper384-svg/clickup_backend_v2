import { getUserAssociationByEmail } from "./getUserAssociationByEmail";
import { getMemberships, getOwnProfile } from "@/lib/supabase/data";
import { Timestamp } from "@/lib/timestamp";
import { Role, type User, type UserAssociation } from "../types";

jest.mock("@/lib/supabase/data", () => ({
  getOwnProfile: jest.fn(),
  getMemberships: jest.fn(),
}));

const mockGetOwnProfile = jest.mocked(getOwnProfile);
const mockGetMemberships = jest.mocked(getMemberships);

describe("getUserAssociationByEmail", () => {
  const userEmail = "test@example.com";
  const lastActive = Timestamp.now();
  const mockProfile: User = {
    id: "testUserId",
    userId: "testUserId",
    signUpFullName: "John Doe",
    signUpEmail: userEmail,
    activeWorkspace: "workspace123",
    lastActive,
  };
  const mockAssociation: UserAssociation = {
    id: "testAssociationId",
    userId: mockProfile.id,
    userEmail,
    userFullName: mockProfile.signUpFullName,
    workspaceId: "workspace123",
    role: Role.member,
    joinedAt: new Date(),
    userLastActive: lastActive,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns the signed-in user's own membership for a matching email", async () => {
    mockGetOwnProfile.mockResolvedValue(mockProfile);
    mockGetMemberships.mockResolvedValue([mockAssociation]);

    await expect(getUserAssociationByEmail(userEmail)).resolves.toEqual(
      mockAssociation
    );
    expect(mockGetMemberships).toHaveBeenCalledWith(mockProfile.id);
  });

  it("returns undefined for another user's email without probing memberships", async () => {
    mockGetOwnProfile.mockResolvedValue(mockProfile);

    await expect(
      getUserAssociationByEmail("someone-else@example.com")
    ).resolves.toBeUndefined();
    expect(mockGetMemberships).not.toHaveBeenCalled();
  });

  it("propagates data-layer errors", async () => {
    mockGetOwnProfile.mockRejectedValue(new Error("Mocked error"));
    await expect(getUserAssociationByEmail(userEmail)).rejects.toThrow(
      "Mocked error"
    );
  });
});
