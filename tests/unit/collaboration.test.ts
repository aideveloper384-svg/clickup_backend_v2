import { columnCalculation, evaluateRollup } from "@/lib/collaboration/calculations";
import {
  dependencyWarnings,
  remapParentSubtaskDates,
  shiftDependentDates,
  wouldCreateDependencyCycle,
} from "@/lib/collaboration/dependencies";
import { canScheduleComments, parseMentions } from "@/lib/collaboration/mentions";
import {
  commitAttachmentRecord,
  deleteAttachmentEverywhere,
  validateAttachment,
} from "@/lib/collaboration/files";
import {
  detectFormulaCycles,
  evaluateFormula,
  FormulaError,
} from "@/lib/collaboration/formula";
import { renderCommentHtml, sanitizeRichText } from "@/lib/collaboration/sanitize";

describe("formula evaluator", () => {
  it("evaluates arithmetic, functions, and field references", () => {
    expect(evaluateFormula("1 + 2 * 3")).toBe(7);
    expect(evaluateFormula("(1 + 2) * 3")).toBe(9);
    expect(evaluateFormula("SUM(1, 2, 3)")).toBe(6);
    expect(evaluateFormula("AVG(2, 4)")).toBe(3);
    expect(evaluateFormula("IF(1 > 0, 10, 0)")).toBe(10);
    expect(evaluateFormula("ROUND(1.26, 1)")).toBe(1.3);
    expect(evaluateFormula("{Story Points} * 2", { "Story Points": 4 })).toBe(8);
    expect(evaluateFormula("LEN('ab')")).toBe(2);
  });

  it("rejects invalid formulas, division by zero, and circular references", () => {
    expect(() => evaluateFormula("1 +")).toThrow(FormulaError);
    expect(() => evaluateFormula("eval(1)")).toThrow(FormulaError);
    expect(() => evaluateFormula("10 / 0")).toThrow(FormulaError);
    expect(() => evaluateFormula("{Missing}")).toThrow(FormulaError);
    expect(
      detectFormulaCycles([
        { name: "A", expression: "{B} + 1" },
        { name: "B", expression: "{A} * 2" },
      ])
    ).toBe("Circular formula");
    expect(
      detectFormulaCycles([
        { name: "A", expression: "{B} + 1" },
        { name: "B", expression: "2" },
      ])
    ).toBeNull();
  });
});

describe("dependencies", () => {
  const day = 86_400_000;

  it("rejects cycles for blocking and waiting-on links and ignores linked tasks", () => {
    const existing = [
      { sourceTaskId: "a", targetTaskId: "b", relationType: "blocking" as const },
    ];
    expect(
      wouldCreateDependencyCycle(existing, {
        sourceTaskId: "b",
        targetTaskId: "a",
        relationType: "blocking",
      })
    ).toBe(true);
    expect(
      wouldCreateDependencyCycle(existing, {
        sourceTaskId: "a",
        targetTaskId: "b",
        relationType: "waiting_on",
      })
    ).toBe(true);
    expect(
      wouldCreateDependencyCycle(existing, {
        sourceTaskId: "b",
        targetTaskId: "a",
        relationType: "linked",
      })
    ).toBe(false);
    expect(
      wouldCreateDependencyCycle([], {
        sourceTaskId: "a",
        targetTaskId: "a",
        relationType: "blocking",
      })
    ).toBe(true);
  });

  it("warns on incomplete blockers and remaps parent, subtask, and waiting dates", () => {
    const tasks = [
      { id: "parent", parentTaskId: null, startMs: 0, dueMs: 5 * day, status: "todo" },
      { id: "child", parentTaskId: "parent", startMs: day, dueMs: 4 * day, status: "completed" },
      { id: "wait", parentTaskId: null, startMs: 2 * day, dueMs: 6 * day, status: "todo" },
    ];
    const shrunk = remapParentSubtaskDates(
      [{ ...tasks[0], dueMs: 3 * day }, tasks[1]],
      "parent"
    );
    expect(shrunk.find((task) => task.id === "child")?.dueMs).toBe(3 * day);

    const extended = remapParentSubtaskDates(
      [tasks[0], { ...tasks[1], dueMs: 9 * day, status: "todo" }],
      "child"
    );
    expect(extended.find((task) => task.id === "parent")?.dueMs).toBe(9 * day);

    const shifted = shiftDependentDates(
      [{ sourceTaskId: "parent", targetTaskId: "wait", relationType: "blocking" }],
      tasks,
      "parent",
      day
    );
    expect(shifted[0].startMs).toBe(3 * day);
    expect(shifted[0].dueMs).toBe(7 * day);

    const warnings = dependencyWarnings(
      { id: "child", startMs: 0, dueMs: day, status: "completed" },
      new Map([["parent", { id: "parent", startMs: 0, dueMs: day, status: "todo" }]]),
      [{ sourceTaskId: "child", targetTaskId: "parent", relationType: "waiting_on" }]
    );
    expect(warnings).toContain("Waiting on an incomplete task");
  });
});

describe("comments, files, and calculations", () => {
  it("strips active content and keeps safe markup and mentions", () => {
    const dirty = `<script>alert(1)</script><b onclick="alert(1)">ok</b><a href="javascript:alert(1)">x</a> @[user:11111111-1111-4111-8111-111111111111:Ada]`;
    const clean = sanitizeRichText(dirty);
    expect(clean.toLowerCase()).not.toContain("<script");
    expect(clean.toLowerCase()).not.toContain("onclick");
    expect(clean.toLowerCase()).not.toContain("javascript:");
    expect(clean).toContain("<b>ok</b>");
    const rendered = renderCommentHtml(clean);
    expect(rendered).toContain('data-mention="user"');
    expect(rendered).toContain("@Ada");
    expect(parseMentions(clean)).toEqual([
      {
        kind: "user",
        id: "11111111-1111-4111-8111-111111111111",
        label: "Ada",
      },
    ]);
  });

  it("validates files and rolls back a failed record insert", async () => {
    expect(validateAttachment({ name: "a.png", type: "image/png", size: 12 }).ok).toBe(true);
    expect(validateAttachment({ name: "a.svg", type: "image/svg+xml", size: 12 }).ok).toBe(false);
    expect(validateAttachment({ name: "a.exe", type: "application/octet-stream", size: 12 }).ok).toBe(
      false
    );
    expect(validateAttachment({ name: "a.png", type: "image/png", size: 26 * 1024 * 1024 }).ok).toBe(
      false
    );

    const removed: string[] = [];
    await expect(
      commitAttachmentRecord(
        { id: "1" },
        {
          insertRecord: async () => {
            throw new Error("insert failed");
          },
          removeObject: async (path) => {
            removed.push(path);
          },
        },
        "ws/task/file.png"
      )
    ).rejects.toThrow("insert failed");
    expect(removed).toEqual(["ws/task/file.png"]);

    const deleted = { record: false, paths: [] as string[] };
    await deleteAttachmentEverywhere(
      ["ws/task/file.png", "ws/task/file-v1.png"],
      async () => {
        deleted.record = true;
      },
      async (paths) => {
        deleted.paths = paths;
      }
    );
    expect(deleted.record).toBe(true);
    expect(deleted.paths).toHaveLength(2);
  });

  it("calculates columns and rollups and gates scheduled comments", () => {
    expect(columnCalculation([1, 2, null, 3], "sum")).toBe(6);
    expect(columnCalculation([1, 3], "avg")).toBe(2);
    expect(columnCalculation([4, 1, 9], "min")).toBe(1);
    expect(columnCalculation([4, 1, 9], "max")).toBe(9);
    expect(columnCalculation([1, null, ""], "count")).toBe(1);
    expect(evaluateRollup([{ amount: 5 }, { amount: 7 }], "sum")).toBe(12);
    expect(canScheduleComments("free")).toBe(false);
    expect(canScheduleComments("unlimited")).toBe(true);
    expect(canScheduleComments("business")).toBe(true);
  });
});
