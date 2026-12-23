import { describe, expect, it, vi } from "vitest";

import { HttpError } from "@/server/auth/require-session";
import { normalizeStaffAccessProfile } from "@/server/auth/staff-access-profile";
import { ProductionJobConflictError } from "@/server/production/production-job-service";
import { createFormsJobRoute } from "./route-handler";
import * as publicRoute from "./route";

const adminAccess = {
  user: { id: "admin-1", email: "admin@example.test" },
  formRole: "admin" as const,
  formProfile: null,
};
const context = { params: Promise.resolve({ jobId: "550e8400-e29b-41d4-a716-446655440000" }) };
type RouteContext = typeof context;

function request(body: object, origin = "https://shop.example.test") {
  return new Request("https://shop.example.test/api/forms/jobs/550e8400-e29b-41d4-a716-446655440000", {
    method: "PATCH",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

function deleteRequest(body: object, origin = "https://shop.example.test") {
  return new Request("https://shop.example.test/api/forms/jobs/550e8400-e29b-41d4-a716-446655440000", {
    method: "DELETE",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

function evidenceRequest(body: object, origin = "https://shop.example.test") {
  return new Request("https://shop.example.test/api/forms/jobs/550e8400-e29b-41d4-a716-446655440000", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

describe("forms job inline update route", () => {
  it("exports an order delete handler through the Next.js route", () => {
    expect(publicRoute.DELETE).toBeTypeOf("function");
  });

  it("lets only an administrator delete a manual order and cleans its stored files", async () => {
    const removeManual = vi.fn().mockResolvedValue({
      result: "deleted",
      jobNumber: "07243",
      files: [{ id: "file-1", storageKey: "private-uploads/file-1.bin" }],
    });
    const remove = vi.fn().mockResolvedValue(undefined);
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update: vi.fn(),
      detail: vi.fn(),
      removeManual,
      remove,
      trustedOrigin: "https://shop.example.test",
    } as never) as ReturnType<typeof createFormsJobRoute> & {
      DELETE: (request: Request, context: RouteContext) => Promise<Response>;
    };

    const response = await route.DELETE(deleteRequest({
      expectedJobNumber: "07243",
      idempotencyKey: "delete-order-07243",
    }), context);

    expect(response.status).toBe(200);
    expect(removeManual).toHaveBeenCalledWith(
      { userId: "admin-1", email: "admin@example.test" },
      "550e8400-e29b-41d4-a716-446655440000",
      { expectedJobNumber: "07243", idempotencyKey: "delete-order-07243" },
    );
    expect(remove).toHaveBeenCalledWith({ id: "file-1", storageKey: "private-uploads/file-1.bin" });
    await expect(response.json()).resolves.toMatchObject({ result: "deleted", jobNumber: "07243", storageCleanupFailed: 0 });
  });

  it("denies order deletion to non-admin Forms staff", async () => {
    const removeManual = vi.fn();
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue({
        user: { id: "manager-1", email: "manager@example.test" },
        formRole: "form_staff",
        formProfile: null,
      }),
      update: vi.fn(),
      detail: vi.fn(),
      removeManual,
      remove: vi.fn(),
      trustedOrigin: "https://shop.example.test",
    } as never) as ReturnType<typeof createFormsJobRoute> & {
      DELETE: (request: Request, context: RouteContext) => Promise<Response>;
    };

    const response = await route.DELETE(deleteRequest({
      expectedJobNumber: "07243",
      idempotencyKey: "delete-order-07243",
    }), context);

    expect(response.status).toBe(403);
    expect(removeManual).not.toHaveBeenCalled();
  });

  it("maps an inline milestone to the existing audited production update", async () => {
    const update = vi.fn().mockResolvedValue("updated");
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update,
      detail: vi.fn().mockResolvedValue({ job: { updatedAt: new Date("2026-08-05T02:00:00.000Z") } }),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.PATCH(request({
      field: "printed", value: true,
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z",
      idempotencyKey: "inline-printed-123",
    }), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ version: "2026-08-05T02:00:00.000Z" });
    expect(update).toHaveBeenCalledWith(
      { userId: "admin-1", email: "admin@example.test" },
      expect.objectContaining({
        jobId: "550e8400-e29b-41d4-a716-446655440000",
        milestones: { printed: true },
      }),
      { canUpdateFinance: true },
    );
  });

  it("maps manual Delivered HOLD to on-hold without marking delivery complete", async () => {
    const update = vi.fn().mockResolvedValue("updated");
    const detail = vi.fn().mockResolvedValue({
      job: {
        source: "manual",
        manualStatus: "designing",
        updatedAt: new Date("2026-08-05T02:00:00.000Z"),
      },
    });
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update,
      detail,
      trustedOrigin: "https://shop.example.test",
    });

    const response = await route.PATCH(request({
      field: "delivered", value: "hold",
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z",
      idempotencyKey: "inline-delivered-hold",
    }), context);

    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      { userId: "admin-1", email: "admin@example.test" },
      expect.objectContaining({ manualStatus: "on_hold", milestones: { delivered: false } }),
      { canUpdateFinance: true },
    );
  });

  it("accepts the mature full-detail editor payload through the same production service", async () => {
    const update = vi.fn().mockResolvedValue("updated");
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update,
      detail: vi.fn().mockResolvedValue({ job: { updatedAt: new Date("2026-08-05T02:00:00.000Z") } }),
      trustedOrigin: "https://shop.example.test",
    });
    const body = {
      urgent: true,
      neededDate: "2026-08-12",
      deliveryMethod: "post",
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z",
      idempotencyKey: "detail-update-123",
    };
    const response = await route.PATCH(request(body), context);
    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      { userId: "admin-1", email: "admin@example.test" },
      { ...body, jobId: "550e8400-e29b-41d4-a716-446655440000" },
      { canUpdateFinance: true },
    );
  });

  it("uses Forms update permission and returns authoritative pin state", async () => {
    const update = vi.fn().mockResolvedValue("updated");
    const requirePermission = vi.fn().mockResolvedValue(adminAccess);
    const route = createFormsJobRoute({
      requirePermission,
      update,
      detail: vi.fn().mockResolvedValue({ job: {
        updatedAt: new Date("2026-09-24T09:00:01Z"),
        pinnedAt: new Date("2026-09-24T09:00:00Z"),
        deliveredAt: null,
      } }),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.PATCH(request({
      pinned: true,
      expectedUpdatedAt: "2026-09-24T08:59:00.000Z",
      idempotencyKey: "pin-order-123",
    }), context);
    expect(response.status).toBe(200);
    expect(requirePermission).toHaveBeenCalledWith("update_jobs");
    expect(update).toHaveBeenCalledWith(
      { userId: "admin-1", email: "admin@example.test" },
      expect.objectContaining({ pinned: true, jobId: "550e8400-e29b-41d4-a716-446655440000" }),
      { canUpdateFinance: true },
    );
    expect(await response.json()).toMatchObject({
      pinnedAt: "2026-09-24T09:00:00.000Z", deliveredAt: null,
    });
  });

  it("rejects customer or unauthorised pin requests before mutation", async () => {
    const update = vi.fn();
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockRejectedValue(new HttpError("Forbidden", 403)),
      update,
      detail: vi.fn(),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.PATCH(request({
      pinned: true,
      expectedUpdatedAt: "2026-09-24T08:59:00.000Z",
      idempotencyKey: "pin-order-123",
    }), context);
    expect(response.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects unauthorised, cross-origin and linked web finance changes before update", async () => {
    const update = vi.fn();
    const forbidden = createFormsJobRoute({
      requirePermission: vi.fn().mockRejectedValue(new HttpError("Forbidden", 403)),
      update,
      detail: vi.fn(),
      trustedOrigin: "https://shop.example.test",
    });
    expect((await forbidden.PATCH(request({}), context)).status).toBe(403);

    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update,
      detail: vi.fn().mockResolvedValue({ job: { source: "web" } }),
      trustedOrigin: "https://shop.example.test",
    });
    expect((await route.PATCH(request({
      field: "urgent", value: true,
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z", idempotencyKey: "inline-urgent-123",
    }, "https://evil.example.test"), context)).status).toBe(403);
    expect((await route.PATCH(request({
      field: "amountPayable", value: 23000,
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z", idempotencyKey: "inline-total-123",
    }), context)).status).toBe(422);
    expect(update).not.toHaveBeenCalled();
  });

  it("maps paid web finance edits into the separate adjustment", async () => {
    const update = vi.fn().mockResolvedValue("updated");
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess), update,
      detail: vi.fn().mockResolvedValue({ job: { source: "web", updatedAt: new Date() }, paymentStatus: "paid", finance: {} }),
      trustedOrigin: "https://shop.example.test",
    });
    const patch = { value: 25000, expectedUpdatedAt: "2026-08-05T01:00:00.000Z", idempotencyKey: "inline-price-123" };
    expect((await route.PATCH(request({ ...patch, field: "artistFee" }), context)).status).toBe(422);
    expect((await route.PATCH(request({ ...patch, field: "amountPayable" }), context)).status).toBe(200);
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0][1]).toMatchObject({ webPayableCents: 25000 });
    expect(update.mock.calls[0][1]).not.toHaveProperty("finance");
    expect((await route.PATCH(request({ ...patch, field: "amountPaid", idempotencyKey: "inline-paid-123" }), context)).status).toBe(200);
    expect(update.mock.calls[1][1]).toMatchObject({ webPaidCents: 25000 });
    expect(update.mock.calls[1][1]).not.toHaveProperty("webPayableCents");
  });

  it("returns 409 when another operator saved the job first", async () => {
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update: vi.fn().mockRejectedValue(new ProductionJobConflictError("The job changed before this update was saved")),
      detail: vi.fn(),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.PATCH(request({
      field: "remark", value: "Updated",
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z", idempotencyKey: "inline-remark-123",
    }), context);
    expect(response.status).toBe(409);
  });

  it("prevents assigned-only Staff from updating another artist's job", async () => {
    const update = vi.fn();
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue({
        user: { id: "artist-1", email: "artist@example.test" },
        formRole: "staff",
        formProfile: normalizeStaffAccessProfile({
          adminPermissions: [],
          formPermissions: { access_forms: true, view_jobs: true, update_jobs: true },
          assignedOnly: true,
        }),
      }),
      update,
      detail: vi.fn().mockResolvedValue({ job: { assignedUserId: "artist-2" } }),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.PATCH(request({
      field: "remark", value: "Should not save",
      expectedUpdatedAt: "2026-08-05T01:00:00.000Z", idempotencyKey: "assigned-only-123",
    }), context);
    expect(response.status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });

  it("requires Forms finance permission but rejects evidence after finalization", async () => {
    const recordConversionEvidence = vi.fn().mockResolvedValue("already_finalized");
    const requirePermission = vi.fn().mockResolvedValue(adminAccess);
    const route = createFormsJobRoute({
      requirePermission,
      update: vi.fn(),
      detail: vi.fn(),
      recordConversionEvidence,
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.POST(evidenceRequest({
      consentDecision: "denied",
      consentRecordedAt: "2026-08-28T04:30:00.000Z",
      source: "meta",
    }), context);

    expect(response.status).toBe(409);
    expect(requirePermission).toHaveBeenCalledWith("update_finance");
    expect(recordConversionEvidence).toHaveBeenCalledWith({
      jobId: "550e8400-e29b-41d4-a716-446655440000",
      actor: { userId: "admin-1", email: "admin@example.test" },
      consentDecision: "denied",
      consentRecordedAt: new Date("2026-08-28T04:30:00.000Z"),
      source: "meta",
      attribution: undefined,
    });
  });

  it("does not let ordinary Forms update permission write advertising evidence", async () => {
    const recordConversionEvidence = vi.fn();
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockRejectedValue(new HttpError("Forbidden", 403)),
      update: vi.fn(),
      detail: vi.fn(),
      recordConversionEvidence,
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.POST(evidenceRequest({
      consentDecision: "granted",
      consentRecordedAt: "2026-08-28T04:30:00.000Z",
      source: "google",
      attribution: { gclid: "synthetic-gclid" },
    }), context);

    expect(response.status).toBe(403);
    expect(recordConversionEvidence).not.toHaveBeenCalled();
  });

  it("prevents assigned-only finance staff from recording evidence on another artist's job", async () => {
    const recordConversionEvidence = vi.fn();
    const detail = vi.fn().mockResolvedValue({ job: { assignedUserId: "artist-2" } });
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue({
        user: { id: "artist-1", email: "artist@example.test" },
        formRole: "staff",
        formProfile: normalizeStaffAccessProfile({
          adminPermissions: [],
          formPermissions: { access_forms: true, view_jobs: true, update_finance: true },
          assignedOnly: true,
        }),
      }),
      update: vi.fn(),
      detail,
      recordConversionEvidence,
      trustedOrigin: "https://shop.example.test",
    });

    const response = await route.POST(evidenceRequest({
      consentDecision: "granted",
      consentRecordedAt: "2026-08-28T04:30:00.000Z",
      source: "meta",
      attribution: { fbp: "fb.1.1720000000000.123456789" },
    }), context);

    expect(response.status).toBe(404);
    expect(detail).toHaveBeenCalledWith(
      "550e8400-e29b-41d4-a716-446655440000",
      { canViewFinance: false },
    );
    expect(recordConversionEvidence).not.toHaveBeenCalled();
  });
});

describe("forms job detail route", () => {
  it("includes permission-filtered files, notifications and assignees for the drawer", async () => {
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue(adminAccess),
      update: vi.fn(),
      detail: vi.fn().mockResolvedValue({ job: { assignedUserId: null, customerEmail: "a@example.test", customerPhone: "1" }, finance: null, audit: [] }),
      listFiles: vi.fn().mockResolvedValue({ files: [{ id: "file-1" }], revision: { changesRequested: 0, freeRevisionsRemaining: 2, requiresAdditionalChargeReview: false } }),
      listNotifications: vi.fn().mockResolvedValue([{ fileId: "file-1", status: "sent" }]),
      assignees: vi.fn().mockResolvedValue([{ id: "artist-1", name: "Artist" }]),
    });
    const response = await route.GET(new Request("https://shop.example.test"), context);
    expect(await response.json()).toMatchObject({
      files: [{ id: "file-1" }],
      notifications: [{ fileId: "file-1" }],
      assignees: [{ id: "artist-1" }],
      revision: { freeRevisionsRemaining: 2 },
    });
  });

  it("enforces assigned-only Staff scope and redacts protected detail fields", async () => {
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue({
        user: { id: "artist-1", email: "artist@example.test" },
        formRole: "staff",
        formProfile: normalizeStaffAccessProfile({
          adminPermissions: [],
          formPermissions: { access_forms: true, view_jobs: true },
          assignedOnly: true,
        }),
      }),
      update: vi.fn(),
      detail: vi.fn().mockResolvedValue({
        job: { id: "550e8400-e29b-41d4-a716-446655440000", assignedUserId: "artist-1", customerEmail: "private@example.test", customerPhone: "0210000000" },
        finance: null,
        audit: [{ id: "audit-1", actorEmail: "admin@example.test" }],
      }),
      trustedOrigin: "https://shop.example.test",
    });
    const response = await route.GET(
      new Request("https://shop.example.test/api/forms/jobs/550e8400-e29b-41d4-a716-446655440000"),
      context,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.detail.job).toMatchObject({ customerEmail: "", customerPhone: "" });
    expect(body.detail.audit).toEqual([]);
  });

  it("returns 404 when assigned-only Staff opens another artist's job", async () => {
    const route = createFormsJobRoute({
      requirePermission: vi.fn().mockResolvedValue({
        user: { id: "artist-1", email: "artist@example.test" },
        formRole: "staff",
        formProfile: normalizeStaffAccessProfile({
          adminPermissions: [], formPermissions: { access_forms: true, view_jobs: true }, assignedOnly: true,
        }),
      }),
      update: vi.fn(),
      detail: vi.fn().mockResolvedValue({ job: { assignedUserId: "artist-2" } }),
    });
    expect((await route.GET(new Request("https://shop.example.test"), context)).status).toBe(404);
  });
});
