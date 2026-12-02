import { createSpace } from "./createSpace";
import { createNewSpace } from "@/lib/supabase/data";
import type { NewDefaultSpace } from "../types";

jest.mock("@/lib/supabase/data", () => ({
  createNewSpace: jest.fn(),
}));

const mockCreateNewSpace = jest.mocked(createNewSpace);

describe("createSpace", () => {
  const formData: NewDefaultSpace = {
    name: "Test Space",
    isPrivate: true,
    desc: "Test description",
    icon: { activeColor: "indigo-500", selectedIconName: "Bug" },
    filtersState: {
      isOpen: false,
      searchQuery: "",
      assignedToMe: false,
      assignedTo: [],
      statuses: [],
    },
  };
  const workspaceId = "workspace123";

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("passes the form data and workspace id to the data layer", async () => {
    mockCreateNewSpace.mockResolvedValue({ id: "space123" });

    await expect(createSpace(formData, workspaceId)).resolves.toEqual({
      id: "space123",
    });
    expect(mockCreateNewSpace).toHaveBeenCalledWith(formData, workspaceId);
  });

  it("propagates data-layer errors", async () => {
    mockCreateNewSpace.mockRejectedValue(new Error("Mocked error"));
    await expect(createSpace(formData, workspaceId)).rejects.toThrow(
      "Mocked error"
    );
  });
});
