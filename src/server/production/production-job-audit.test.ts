import { describe, expect, it } from "vitest";

import { productionJobAuditChanges } from "./production-job-audit";

describe("production job audit changes", () => {
  it("records only actual operational changes with safe before and after values", () => {
    expect(productionJobAuditChanges({
      customerName: "Private customer",
      internalNotes: "Private old note",
      urgent: false,
      manualStatus: "designing",
      deliveredAt: null,
      amountPaidCents: 5_000,
    }, {
      customerName: "Different private customer",
      internalNotes: "Private new note",
      urgent: false,
      manualStatus: "on_hold",
      deliveredAt: new Date("2026-08-23T00:00:00.000Z"),
      amountPaidCents: 7_500,
    })).toEqual([
      { field: "customerName" },
      { field: "internalNotes", before: "Private old note", after: "Private new note" },
      { field: "manualStatus", before: "designing", after: "on hold" },
      { field: "deliveredAt", before: "NO", after: "YES" },
      { field: "amountPaidCents", before: "$50.00", after: "$75.00" },
    ]);
  });

  it("preserves remark text and records additions and removals", () => {
    const remark = "Artwork_v2 ready\nCollect Friday";
    expect(productionJobAuditChanges({ internalNotes: null }, { internalNotes: remark }))
      .toEqual([{ field: "internalNotes", before: "—", after: remark }]);
    expect(productionJobAuditChanges({ internalNotes: remark }, { internalNotes: "" }))
      .toEqual([{ field: "internalNotes", before: remark, after: "—" }]);
    expect(productionJobAuditChanges({ internalNotes: null }, { internalNotes: "" })).toEqual([]);
  });

  it("ignores resubmitted milestones but records reversals and cost changes", () => {
    const first = new Date("2026-12-21T19:12:00Z");
    const later = new Date("2026-12-21T19:13:00Z");
    expect(productionJobAuditChanges(
      { fileSentAt: first, printedAt: first, completedAt: first, materialCostCents: 0 },
      { fileSentAt: later, printedAt: later, completedAt: null, materialCostCents: 2000 },
    )).toEqual([
      { field: "completedAt", before: "YES", after: "NO" },
      { field: "materialCostCents", before: "$0.00", after: "$20.00" },
    ]);
  });

  it("does not claim unchanged fields or unchanged items changed", () => {
    const items = [{ productTitle: "Canvas", sizeLabel: "A2", quantity: 1, designText: "", notes: "" }];
    expect(productionJobAuditChanges(
      { customerSource: "email", neededDate: "2026-08-30" },
      { customerSource: "email", neededDate: "2026-08-30" },
      items,
      items,
    )).toEqual([]);
  });

  it("reports product changes without putting customer artwork text into the audit", () => {
    expect(productionJobAuditChanges(
      {},
      {},
      [{ productTitle: "Canvas", sizeLabel: "A2", quantity: 1, designText: "private old", notes: "" }],
      [{ productTitle: "Canvas", sizeLabel: "A1", quantity: 1, designText: "private new", notes: "" }],
    )).toEqual([{ field: "items" }]);
  });
});
