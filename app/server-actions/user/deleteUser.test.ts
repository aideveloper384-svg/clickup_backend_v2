import { deleteCurrentUserProfile } from "./deleteUser";
import { requireCurrentUserId } from "@/lib/supabase/auth";

jest.mock("@/lib/supabase/auth", () => ({
  requireCurrentUserId: jest.fn(),
}));

jest.mock("@/lib/supabase/client", () => {
  const eq = jest.fn().mockResolvedValue({ error: null });
  return {
    __eq: eq,
    createClient: jest.fn(() => ({
      from: jest.fn(() => ({
        delete: jest.fn(() => ({ eq })),
      })),
    })),
  };
});

const mockRequireCurrentUserId = jest.mocked(requireCurrentUserId);
const clientMock = jest.requireMock("@/lib/supabase/client") as {
  __eq: jest.Mock;
};

describe("deleteCurrentUserProfile", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clientMock.__eq.mockResolvedValue({ error: null });
  });

  it("ignores caller-supplied ids and deletes only the signed-in profile", async () => {
    mockRequireCurrentUserId.mockResolvedValue("session-user");

    await deleteCurrentUserProfile("attacker-controlled-id");

    expect(clientMock.__eq).toHaveBeenCalledWith("id", "session-user");
  });

  it("propagates data-layer errors", async () => {
    mockRequireCurrentUserId.mockResolvedValue("session-user");
    clientMock.__eq.mockRejectedValue(new Error("Mocked error"));

    await expect(deleteCurrentUserProfile()).rejects.toThrow("Mocked error");
  });
});
