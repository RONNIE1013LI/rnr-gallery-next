import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductionJobForm } from "./production-job-form";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("ProductionJobForm", () => {
  const assignees = [
    { id: "staff-1", name: "Studio Artist", email: "artist@example.test" },
  ];
  const ExistingManualEditor = ProductionJobForm as unknown as ComponentType<Record<string, unknown>>;
  const existingOrder = {
    id: "5b25574f-e1e4-4b29-927d-c24c5efc4d8b",
    jobNumber: "08000",
    expectedUpdatedAt: "2026-08-21T08:00:00.000Z",
    submittedAt: "21 Aug 2026, 7:30 am",
    updatedAt: "21 Aug 2026, 8:00 am",
    submittedBy: "Ronnie Li",
    size: "A2",
    sizeOther: "",
    customerName: "Saved Customer",
    customerEmail: "saved@example.test",
    customerPhone: "+64210000000",
    customerSource: "messenger",
    urgent: true,
    neededDate: "2026-08-28",
    deliveryMethod: "post",
    deliveryAddress: "8 George Street\nSydney NSW 2000",
    paymentReconciliationStatus: "Afterpay",
    assignedUserId: "staff-1",
    internalNotes: "Saved remark",
    manualStatus: "designing",
    amountPayableCents: 15_000,
    amountPaidCents: 5_000,
    materialCostCents: 2_500,
    milestones: { fileSent: true, downloaded: false, printed: false, completed: false, customerNotified: false, delivered: false },
    audit: [
      {
        id: "audit-3", action: "production_job.updated", actorName: "Ronnie Li", createdAt: "21 Aug 2026, 8:30 am",
        afterSummary: { changes: [
          { field: "manualStatus", before: "designing", after: "on hold" },
          { field: "customerEmail" },
        ] },
      },
      {
        id: "audit-2", action: "production_job.updated", actorName: "Rosemary", createdAt: "21 Aug 2026, 8:00 am",
        beforeSummary: { fieldKey: "delivered", value: "NO" },
        afterSummary: { fieldKey: "delivered", value: "HOLD" },
      },
      { id: "audit-1", action: "production_job.created", actorName: "Ronnie Li", createdAt: "21 Aug 2026, 7:30 am" },
    ],
  };

  function manualGroup(name: string) {
    return screen.getByRole("radiogroup", { name });
  }

  function chooseManualOption(groupName: string, optionName: string) {
    fireEvent.click(within(manualGroup(groupName)).getByRole("radio", { name: optionName }));
  }

  function fillRequiredManualOrder() {
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Payment Customer" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "021 000 0000" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Canvas" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "A2" } });
  }

  it("places voucher generation in the manual toolbar, removes Back, and keeps voucher controls out of autosave", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      jobId: existingOrder.id, orderNumber: "08000", customerName: "Saved Customer",
      customerEmail: "saved@example.test", customerKey: "customer-1",
      expectedUpdatedAt: existingOrder.expectedUpdatedAt, canIssue: true,
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<ExistingManualEditor assignees={assignees} canManageFinance
      manualEntryLayout canGenerateVoucher endpoint="/api/forms/jobs" existingOrder={existingOrder} />);
    const trigger = screen.getByRole("button", { name: "Generate voucher" });
    expect(trigger.parentElement?.parentElement).toContainElement(screen.getByText("Data entry"));
    expect(trigger.parentElement?.parentElement).toContainElement(screen.getByRole("button", { name: "Invoice" }));
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Back" })).not.toBeInTheDocument();
    fireEvent.click(trigger);
    const confirmation = await screen.findByRole("checkbox");
    expect(confirmation.closest("[data-voucher-controls]")).not.toBeNull();
    fireEvent.click(confirmation);
    fireEvent.blur(confirmation);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/forms/jobs/${existingOrder.id}/voucher`);
    expect(container.querySelectorAll("form")).toHaveLength(1);
    fireEvent.click(trigger);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("hides voucher generation for unsaved or unauthorized orders and shows it for saved web orders", () => {
    const { rerender } = render(<ExistingManualEditor assignees={assignees} canManageFinance
      manualEntryLayout canGenerateVoucher />);
    expect(screen.queryByRole("button", { name: "Generate voucher" })).not.toBeInTheDocument();
    rerender(<ExistingManualEditor assignees={assignees} canManageFinance manualEntryLayout existingOrder={existingOrder} />);
    expect(screen.queryByRole("button", { name: "Generate voucher" })).not.toBeInTheDocument();
    rerender(<ExistingManualEditor assignees={assignees} canManageFinance manualEntryLayout canGenerateVoucher
      existingOrder={{ ...existingOrder, source: "web" }} />);
    expect(screen.getByRole("button", { name: "Generate voucher" })).toBeInTheDocument();
  });

  it("keeps the pin control beside Data entry and follows the server response", async () => {
    const pinnedAt = "2026-09-24T09:00:00.000Z";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-09-24T09:00:01.000Z", pinnedAt, deliveredAt: null,
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      canPin
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={{ ...existingOrder, pinnedAt: null }}
    />);
    const button = screen.getByRole("button", { name: "Pin order" });
    expect(button.parentElement?.textContent).toContain("Data entry");
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: "Unpin order" }))
      .toHaveAttribute("aria-pressed", "true"));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ pinned: true });
  });

  it("saves a pending Data entry edit together with the requested pin", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-09-24T09:00:01.000Z",
      pinnedAt: "2026-09-24T09:00:00.000Z", deliveredAt: null,
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      canPin
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={{ ...existingOrder, pinnedAt: null }}
    />);
    const name = screen.getByLabelText("Cust.Name");
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Edited before pin" } });
    fireEvent.blur(name);
    fireEvent.click(screen.getByRole("button", { name: "Pin order" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      pinned: true, customerName: "Edited before pin",
    });
  });

  it("disables pinning for shipped orders and without edit permission", () => {
    const { rerender } = render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      canPin
      manualEntryLayout
      existingOrder={{ ...existingOrder, milestones: { ...existingOrder.milestones, delivered: true } }}
    />);
    expect(screen.getByRole("button", { name: "Pin order" })).toBeDisabled();
    rerender(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      manualEntryLayout
      existingOrder={existingOrder}
    />);
    expect(screen.queryByRole("button", { name: "Pin order" })).not.toBeInTheDocument();
  });

  it("marks only a new manual order for persistent submit actions", () => {
    const { container, rerender } = render(
      <ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout />,
    );

    expect(container.querySelector("form")?.className).toContain("manualEntryCreateForm");

    rerender(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
    />);

    expect(container.querySelector("form")?.className).not.toContain("manualEntryCreateForm");
  });

  it("reopens a saved manual order in the same editable Data entry form and persists every field", async () => {
    const onSaved = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-08-21T09:00:00.000Z",
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-edit-request-0001" });

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
      onSaved={onSaved}
    />);

    expect(within(manualGroup("Size")).getByRole("radio", { name: "A2" })).toBeChecked();
    expect(screen.getByLabelText("Cust.Name")).toHaveValue("Saved Customer");
    expect(screen.getByLabelText("Remark")).toHaveValue("Saved remark");
    expect(screen.getByLabelText("Carrier")).toHaveValue("");
    expect(within(screen.getByLabelText("Carrier")).getByRole("option", { name: "Select carrier" })).toBeInTheDocument();
    expect(within(screen.getByLabelText("Carrier")).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Select carrier", "Aramex NZ", "NZ Couriers", "NZ Post", "DHL",
    ]);
    expect(within(manualGroup("File Sent")).getByRole("radio", { name: "YES" })).toBeChecked();
    expect(screen.getByText("Production Job Created")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Updated Customer" } });
    fireEvent.blur(screen.getByLabelText("Cust.Name"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/forms/jobs/${existingOrder.id}`,
      expect.objectContaining({ method: "PATCH" }),
    );
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      expectedUpdatedAt: existingOrder.expectedUpdatedAt,
      customerName: "Updated Customer",
      customerEmail: "saved@example.test",
      customerPhone: "+64210000000",
      items: [{ productTitle: "Canvas", sizeLabel: "A2", quantity: 1 }],
      finance: { amountPayableCents: 15_000, amountPaidCents: 5_000, materialCostCents: 2_500 },
      milestones: { fileSent: true, downloaded: false },
    });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("does not submit production, delivery or finance fields without their specific permissions", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-08-21T09:00:00.000Z",
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      canUploadFiles={false}
      canUpdateProductionStatus={false}
      canUpdateDeliveryStatus={false}
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
    />);

    expect(within(manualGroup("File Sent")).getByRole("radio", { name: "YES" })).toBeDisabled();
    expect(within(manualGroup("Shipped")).getByRole("radio", { name: "HOLD" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Updated Customer" } });
    fireEvent.blur(screen.getByLabelText("Cust.Name"));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).not.toHaveProperty("finance");
    expect(payload).not.toHaveProperty("paymentReconciliationStatus");
    expect(payload).not.toHaveProperty("milestones");
    expect(payload).not.toHaveProperty("manualStatus");
  });

  it.each([
    ["paid", "post", 15000], ["partially paid", "pickup", 5000], ["unpaid", "post", 0],
  ])("saves %s web production fields without overwriting checkout-owned data (%s)", async (_status, deliveryMethod, paid) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: "updated", version: "2026-08-21T09:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<ExistingManualEditor assignees={assignees} canManageFinance canViewInvoice={false}
      showTrackingForWebOrder
      manualEntryLayout endpoint="/api/forms/jobs" onSaved={onSaved}
      existingOrder={{ ...existingOrder, source: "web", deliveryMethod, amountPaidCents: paid,
      customerSource: "web", products: [
          { productTitle: "Original Canvas", quantity: 2, size: "A2", sizeOther: "" },
          { productTitle: "Original Banner", quantity: 3, size: "Custom Size", sizeOther: "850 x 2000 mm" },
        ], trackingCarrier: "NZ Post", trackingNumber: "TRACK-1", trackingUrl: "https://tracking.example/TRACK-1" }} />);
    expect(screen.getByText("Original Canvas × 2")).toBeInTheDocument();
    expect(screen.getByText("Original Banner × 3")).toBeInTheDocument();
    for (const label of ["Cust.Name", "Email", "PhoneNo.", "AmtPaid", "AmtPayable", "Material Cost"]) {
      expect(screen.getByRole("textbox", { name: label })).toBeDisabled();
    }
    expect(screen.queryByRole("heading", { name: "Change log" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Remark")).toHaveValue("Saved remark");
    expect(screen.getByLabelText("Carrier")).toHaveValue("NZ Post");
    fireEvent.change(screen.getByLabelText("Carrier"), { target: { value: "DHL" } });
    fireEvent.change(screen.getByLabelText("Remark"), { target: { value: "Updated production note" } });
    fireEvent.blur(screen.getByLabelText("Remark"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({ internalNotes: "Updated production note", customerSource: "web", deliveryMethod,
      paymentReconciliationStatus: "Afterpay", milestones: { fileSent: true }, trackingCarrier: "DHL",
      trackingNumber: "TRACK-1", trackingUrl: "https://tracking.example/TRACK-1" });
    for (const field of ["items", "finance", "manualStatus", "customerName", "customerEmail", "customerPhone", "orderId", "webOrderNumber", "designRequirements"]) {
      expect(payload).not.toHaveProperty(field);
    }
  });

  it("saves a web price reduction without overwriting checkout payments", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: "updated", version: "2026-08-21T09:00:00.000Z" })));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<ExistingManualEditor assignees={assignees} canManageFinance canViewInvoice={false}
      manualEntryLayout endpoint="/api/forms/jobs" onSaved={onSaved}
      existingOrder={{ ...existingOrder, source: "web", paymentStatus: "paid", amountPaidCents: 15000, products: [] }} />);
    const price = screen.getByRole("textbox", { name: "AmtPayable" });
    expect(price).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "AmtPaid" })).toBeEnabled();
    fireEvent.change(price, { target: { value: "125.50" } });
    expect(screen.getByLabelText("Credit")).toHaveValue("24.50");
    fireEvent.blur(price);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload.webPayableCents).toBe(12550);
    expect(payload).not.toHaveProperty("finance");
  });

  it("records the new paid total after a web top-up without changing payable", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: "updated", version: "2026-08-21T09:00:00.000Z" })));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<ExistingManualEditor assignees={assignees} canManageFinance canViewInvoice={false}
      manualEntryLayout endpoint="/api/forms/jobs" onSaved={onSaved}
      existingOrder={{ ...existingOrder, source: "web", paymentStatus: "paid", amountPayableCents: 23870, amountPaidCents: 20870, products: [] }} />);
    const paid = screen.getByLabelText("AmtPaid");
    expect(paid).toBeEnabled();
    expect(screen.getByLabelText("AmtOwe")).toHaveValue("30.00");
    fireEvent.change(paid, { target: { value: "238.70" } });
    expect(screen.getByLabelText("AmtOwe")).toHaveValue("0.00");
    fireEvent.blur(paid);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(payload.webPaidCents).toBe(23870);
    expect(payload).not.toHaveProperty("webPayableCents");
    expect(payload).not.toHaveProperty("finance");
  });

  it("preserves finance visibility for read-only Web operators", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ invoice: null }), { status: 200 })));
    render(<ExistingManualEditor assignees={assignees} canManageFinance={false} canViewInvoice
      canEdit={false} manualEntryLayout existingOrder={{ ...existingOrder, source: "web", paymentStatus: "paid", amountPayableCents: 4000, products: [] }} />);
    expect(screen.getByLabelText("Credit")).toHaveValue("10.00");
    expect(screen.getByRole("textbox", { name: "AmtPaid" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "AmtPaid" })).toHaveValue("50.00");
    expect(screen.getByRole("textbox", { name: "AmtPayable" })).toBeDisabled();
    expect(within(manualGroup("BankRecon")).getByRole("radio", { name: "Afterpay" })).toBeDisabled();
    expect(await screen.findByRole("heading", { name: "Invoice" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create invoice" })).not.toBeInTheDocument();
  });

  it("normalizes every manual-entry money editor to two decimal places on blur", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance manualEntryLayout />);

    for (const label of ["AmtPayable", "AmtPaid", "Material Cost"]) {
      const input = screen.getByLabelText(label);
      fireEvent.change(input, { target: { value: "150" } });
      expect((input as HTMLInputElement).value).toBe("150");
      fireEvent.blur(input);
      expect((input as HTMLInputElement).value).toBe("150.00");
    }
  });

  it("opens the persisted invoice editor from the saved Data entry Invoice button", async () => {
    const invoiceId = "00000000-0000-4000-8000-000000000010";
    const persistedInvoice = {
      id: invoiceId,
      jobId: existingOrder.id,
      invoiceNumber: "INV-08000",
      status: "draft",
      invoiceDate: "2026-08-21",
      dueDate: "2026-08-28",
      reference: "08000",
      webOrderNumber: "",
      businessName: "R&R Gallery",
      businessAddress: "11 Para Close\nAuckland 0632\nNew Zealand",
      businessEmail: "customerservice@rnrgallery.com",
      businessPhone: "+64 21 023 48948",
      businessWebsite: "https://rnrgallery.com/",
      gstNumber: "125-796-389",
      bankAccount: "04-0000-0000000-00",
      customerName: "Saved Customer",
      customerEmail: "saved@example.test",
      customerAddress: "8 George Street\nSydney NSW 2000",
      deliveryAddress: "8 George Street\nSydney NSW 2000",
      currency: "NZD",
      gstRateBasisPoints: 1500,
      pricesIncludeGst: true,
      grossCents: 15_000,
      discountCents: 0,
      subtotalExGstCents: 13_043,
      gstCents: 1_957,
      totalInclGstCents: 15_000,
      notes: "Thank you for your business!",
      terms: "Payment is due within 7 days.",
      issuedAt: null,
      voidedAt: null,
      voidReason: null,
      createdAt: "2026-08-21T08:00:00.000Z",
      updatedAt: "2026-08-21T08:00:00.000Z",
      items: [{
        position: 0,
        code: "A2",
        description: "Canvas - A2",
        quantityMilli: 1_000,
        rateInclGstCents: 15_000,
        lineTotalInclGstCents: 15_000,
      }],
    };
    const fetchMock = vi.fn().mockImplementation(async (url: string) => new Response(JSON.stringify(
      url === `/api/admin/invoices/${invoiceId}/email`
        ? { attempt: null }
        : { invoice: persistedInvoice },
    ), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      manualEntryLayout
      endpoint="/api/forms/jobs"
      invoicePdfBase="/api/forms/invoices"
      existingOrder={existingOrder}
    />);
    fireEvent.click(screen.getByRole("button", { name: "Invoice" }));

    const dialog = await screen.findByRole("dialog", { name: "Edit invoice INV-08000" });
    const customerAddress = await screen.findByLabelText("Customer address");
    const download = screen.getByRole("link", { name: "Download PDF" });
    expect(customerAddress).toHaveValue("8 George Street\nSydney NSW 2000");
    expect(download).toHaveAttribute(
      "href",
      `/api/forms/invoices/${invoiceId}/pdf`,
    );
    expect(download.compareDocumentPosition(customerAddress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Download PDF" })).toBe(download);
    expect(within(dialog.querySelector("header")!).getByRole("link", { name: "Download PDF" })).toBe(download);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith(`/api/admin/invoices/${invoiceId}/email`, expect.any(Object));
  });

  it("shows manual finance fields only to administrators with finance permission", () => {
    const { rerender } = render(
      <ProductionJobForm assignees={assignees} canManageFinance />,
    );
    expect(screen.getByRole("heading", { name: "Payment" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cost / Profit" })).toBeInTheDocument();
    expect(screen.getByLabelText("Amount payable (NZD)")) .toBeInTheDocument();
    expect(screen.getByLabelText("Payment reconciliation")).toBeInTheDocument();
    expect(screen.getByLabelText("Artist paid")).toBeInTheDocument();

    rerender(<ProductionJobForm assignees={assignees} canManageFinance={false} />);
    expect(screen.queryByRole("heading", { name: "Payment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cost / Profit" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Amount payable (NZD)")) .not.toBeInTheDocument();
    expect(screen.queryByLabelText("Payment reconciliation")).not.toBeInTheDocument();
  });

  it("shows payment proof only when finance and file-upload permissions are both present", () => {
    const { rerender } = render(
      <ProductionJobForm assignees={assignees} canManageFinance canUploadFiles />,
    );
    expect(screen.getByLabelText("Payment proof")).toHaveAttribute(
      "accept",
      "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf",
    );
    expect(screen.getByText("JPG, PNG, WebP, HEIC, HEIF or PDF. Maximum 25 MB.")).toBeInTheDocument();

    rerender(
      <ProductionJobForm assignees={assignees} canManageFinance canUploadFiles={false} />,
    );
    expect(screen.queryByLabelText("Payment proof")).not.toBeInTheDocument();

    rerender(
      <ProductionJobForm assignees={assignees} canManageFinance={false} canUploadFiles />,
    );
    expect(screen.queryByLabelText("Payment proof")).not.toBeInTheDocument();
  });

  it.each(["processing", "paid"])(
    "requires a payment proof before creating a %s manual order",
    async (paymentStatus) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
        result: "created",
        job: {
          id: "5b25574f-e1e4-4b29-927d-c24c5efc4d8b",
          jobNumber: "08000",
          updatedAt: "2026-08-17T00:00:00.000Z",
        },
      }), { status: 201, headers: { "Content-Type": "application/json" } }));
      vi.stubGlobal("fetch", fetchMock);

      render(<ProductionJobForm assignees={assignees} canManageFinance canUploadFiles />);
      fillRequiredManualOrder();
      fireEvent.change(screen.getByLabelText("Payment status"), { target: { value: paymentStatus } });
      fireEvent.click(screen.getByRole("button", { name: "Create production job" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        `Attach the payment proof before marking this order as ${paymentStatus}.`,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("creates awaiting payment, uploads proof, then applies the selected paid status", async () => {
    const jobId = "5b25574f-e1e4-4b29-927d-c24c5efc4d8b";
    const updatedAt = "2026-08-17T00:00:00.000Z";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        result: "created",
        job: { id: jobId, jobNumber: "08000", updatedAt },
      }), { status: 201, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "created" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn()
      .mockReturnValueOnce("manual-create-request-1")
      .mockReturnValueOnce("payment-upload-request-1")
      .mockReturnValueOnce("payment-status-request-1") });

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      endpoint="/api/forms/jobs"
      detailBasePath="/order-system/jobs"
    />);
    fillRequiredManualOrder();
    fireEvent.change(screen.getByLabelText("Payment status"), { target: { value: "paid" } });
    fireEvent.change(screen.getByLabelText("Amount payable (NZD)"), { target: { value: "230.50" } });
    fireEvent.change(screen.getByLabelText("Amount paid (NZD)"), { target: { value: "230.50" } });
    const proofInput = screen.getByLabelText("Payment proof") as HTMLInputElement;
    const proof = new File([new Uint8Array([0xff, 0xd8, 0xff])], "receipt.jpg", { type: "image/jpeg" });
    fireEvent.change(proofInput, { target: { files: [proof] } });
    expect(proofInput.files?.[0]).toBe(proof);
    fireEvent.submit(screen.getByRole("button", { name: "Create production job" }).closest("form")!);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(push).toHaveBeenCalledWith(`/order-system/jobs/${jobId}`);

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/forms/jobs");
    const createPayload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(createPayload).toMatchObject({
      manualPaymentStatus: "awaiting_payment",
      amountPayableCents: 23050,
      amountPaidCents: 23050,
    });

    expect(fetchMock.mock.calls[1]?.[0]).toBe(`/api/forms/jobs/${jobId}/files`);
    const uploadPayload = fetchMock.mock.calls[1]?.[1]?.body as FormData;
    expect(uploadPayload.get("kind")).toBe("payment_proof");
    expect(uploadPayload.get("idempotencyKey")).toBe("payment-upload-request-1");
    expect(uploadPayload.get("file")).toBeInstanceOf(File);

    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/forms/jobs/${jobId}`);
    const statusPayload = JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body));
    expect(statusPayload).toEqual({
      expectedUpdatedAt: updatedAt,
      idempotencyKey: "payment-status-request-1",
      finance: {
        manualPaymentStatus: "paid",
        amountPayableCents: 23050,
        amountPaidCents: 23050,
        artistFeeCents: 0,
        materialCostCents: 0,
      },
    });
  });

  it("previews and independently removes any number of selected payment-proof images", () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:receipt-one")
      .mockReturnValueOnce("blob:receipt-two");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
    />);

    const input = screen.getByLabelText("PaymtProved") as HTMLInputElement;
    const first = new File([new Uint8Array([0xff, 0xd8, 0xff])], "receipt-one.jpg", { type: "image/jpeg" });
    const second = new File([new Uint8Array([0xff, 0xd8, 0xff])], "receipt-two.jpg", { type: "image/jpeg" });
    expect(input).toHaveAttribute("multiple");
    expect(input.className).toContain("paymentProofFileInput");

    fireEvent.change(input, { target: { files: [first, second] } });

    expect(screen.getByRole("img", { name: "Payment proof receipt-one.jpg" })).toHaveAttribute("src", "blob:receipt-one");
    expect(screen.getByRole("img", { name: "Payment proof receipt-two.jpg" })).toHaveAttribute("src", "blob:receipt-two");
    expect(screen.getByRole("button", { name: "View payment proof receipt-one.jpg" }).parentElement?.tagName).toBe("ARTICLE");
    expect(screen.getByRole("button", { name: "View payment proof receipt-one.jpg" }).className).toContain("paymentProofPreviewMedia");
    expect(screen.queryByText("receipt-one.jpg")).not.toBeInTheDocument();
    expect(screen.queryByText("receipt-two.jpg")).not.toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Remove receipt-one.jpg" }).parentElement?.tagName).toBe("ARTICLE");

    fireEvent.click(screen.getByRole("button", { name: "Remove receipt-one.jpg" }));

    expect(screen.queryByRole("img", { name: "Payment proof receipt-one.jpg" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Payment proof receipt-two.jpg" })).toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:receipt-one");
  });

  it("opens payment proofs in an in-page carousel with corner close and arrow navigation", () => {
    vi.spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:receipt-one")
      .mockReturnValueOnce("blob:receipt-two");

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
    />);

    fireEvent.change(screen.getByLabelText("PaymtProved"), { target: { files: [
      new File([new Uint8Array([1])], "receipt-one.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array([2])], "receipt-two.jpg", { type: "image/jpeg" }),
    ] } });

    fireEvent.click(screen.getByRole("button", { name: "View payment proof receipt-one.jpg" }));

    const viewer = screen.getByRole("dialog", { name: "Payment proof viewer" });
    expect(within(viewer).getByRole("img", { name: "Payment proof receipt-one.jpg" })).toHaveAttribute("src", "blob:receipt-one");
    expect(within(viewer).getByRole("button", { name: "Previous payment proof" })).toBeInTheDocument();
    expect(within(viewer).getByRole("button", { name: "Next payment proof" })).toBeInTheDocument();

    fireEvent.click(within(viewer).getByRole("button", { name: "Next payment proof" }));
    expect(within(viewer).getByRole("img", { name: "Payment proof receipt-two.jpg" })).toHaveAttribute("src", "blob:receipt-two");

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(within(viewer).getByRole("img", { name: "Payment proof receipt-one.jpg" })).toHaveAttribute("src", "blob:receipt-one");

    fireEvent.click(within(viewer).getByRole("button", { name: "Close payment proof viewer" }));
    expect(screen.queryByRole("dialog", { name: "Payment proof viewer" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View payment proof receipt-two.jpg" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Payment proof viewer" })).not.toBeInTheDocument();
  });

  it("immediately saves a selected proof on an existing manual order and opens the protected original", async () => {
    const proofId = "6f99f301-f798-4cde-b1f1-44d6c08bdf2d";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      file: {
        id: proofId,
        jobId: existingOrder.id,
        kind: "payment_proof",
        version: null,
        originalName: "saved-receipt.jpg",
        mediaType: "image/jpeg",
        sizeBytes: 3,
        createdAt: "2026-08-23T05:00:00.000Z",
        review: null,
      },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "existing-proof-upload-0001" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:saved-receipt");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
    />);

    const proof = new File([new Uint8Array([0xff, 0xd8, 0xff])], "saved-receipt.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByLabelText("PaymtProved"), { target: { files: [proof] } });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/forms/jobs/${existingOrder.id}/files`,
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
    const previewButton = await screen.findByRole("button", { name: "View payment proof saved-receipt.jpg" });
    expect(previewButton.parentElement?.tagName).toBe("ARTICLE");
    expect(previewButton.className).toContain("paymentProofPreviewMedia");
    expect(previewButton.closest("label")).toBeNull();
    expect(screen.getByRole("img", { name: "Payment proof saved-receipt.jpg" })).toBeInTheDocument();
    fireEvent.click(previewButton);
    expect(within(screen.getByRole("dialog", { name: "Payment proof viewer" })).getByRole("img", { name: "Payment proof saved-receipt.jpg" })).toHaveAttribute(
      "src",
      `/api/forms/jobs/${existingOrder.id}/files/${proofId}`,
    );
  });

  it("deletes a saved payment proof with the JSON mutation contract", async () => {
    const savedProof = {
      id: "6f99f301-f798-4cde-b1f1-44d6c08bdf2d",
      jobId: existingOrder.id,
      kind: "payment_proof" as const,
      version: null,
      originalName: "saved-receipt.jpg",
      mediaType: "image/jpeg",
      sizeBytes: 3,
      createdAt: new Date("2026-08-23T05:00:00.000Z"),
      review: null,
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", vi.fn(() => true));

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      canUploadFiles
      canDeleteFiles
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
      existingPaymentProofs={[savedProof]}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Delete saved-receipt.jpg" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/forms/jobs/${existingOrder.id}/files/${savedProof.id}`,
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      },
    );
    expect(screen.queryByRole("img", { name: "Payment proof saved-receipt.jpg" })).not.toBeInTheDocument();
  });

  it("keeps the selected proof visible when immediate saving fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Upload unavailable" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "existing-proof-upload-0002" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:failed-receipt");

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
    />);

    fireEvent.change(screen.getByLabelText("PaymtProved"), { target: { files: [
      new File([new Uint8Array([1])], "failed-receipt.jpg", { type: "image/jpeg" }),
    ] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("Upload unavailable");
    expect(screen.getByRole("img", { name: "Payment proof failed-receipt.jpg" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("lets an administrator delete a manual order after one confirmation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "deleted",
      jobNumber: existingOrder.jobNumber,
      storageCleanupFailed: 0,
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    const confirm = vi.fn(() => true);
    const onDeleted = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", confirm);
    vi.stubGlobal("crypto", { randomUUID: () => "delete-manual-order-0001" });

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance
      canUploadFiles
      canDeleteJob
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
      onDeleted={onDeleted}
    />);

    const deleteButton = screen.getByRole("button", { name: `Delete order ${existingOrder.jobNumber}` });
    fireEvent.click(deleteButton);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(confirm).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/forms/jobs/${existingOrder.id}`,
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({
          expectedJobNumber: existingOrder.jobNumber,
          idempotencyKey: "delete-manual-order-0001",
        }),
      }),
    );
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it("uploads every selected payment proof before applying the paid status", async () => {
    const jobId = "5b25574f-e1e4-4b29-927d-c24c5efc4d8b";
    const updatedAt = "2026-08-17T00:00:00.000Z";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        result: "created",
        job: { id: jobId, jobNumber: "08000", updatedAt },
      }), { status: 201, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "created" }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "created" }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn()
      .mockReturnValueOnce("manual-create-many")
      .mockReturnValueOnce("payment-upload-one")
      .mockReturnValueOnce("payment-upload-two")
      .mockReturnValueOnce("payment-status-many") });
    vi.spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:receipt-one")
      .mockReturnValueOnce("blob:receipt-two");

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      manualEntryLayout
      endpoint="/api/forms/jobs"
      detailBasePath="/order-system/jobs"
    />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Payment Customer" } });
    fireEvent.change(screen.getByLabelText("PhoneNo."), { target: { value: "021 000 0000" } });
    chooseManualOption("Size", "A2");
    fireEvent.change(screen.getByLabelText("AmtPayable"), { target: { value: "230.50" } });
    fireEvent.change(screen.getByLabelText("AmtPaid"), { target: { value: "230.50" } });
    fireEvent.change(screen.getByLabelText("PaymtProved"), { target: { files: [
      new File([new Uint8Array([1])], "receipt-one.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array([2])], "receipt-two.jpg", { type: "image/jpeg" }),
    ] } });
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const firstUpload = fetchMock.mock.calls[1]?.[1]?.body as FormData;
    const secondUpload = fetchMock.mock.calls[2]?.[1]?.body as FormData;
    expect((firstUpload.get("file") as File).name).toBe("receipt-one.jpg");
    expect(firstUpload.get("idempotencyKey")).toBe("payment-upload-one");
    expect((secondUpload.get("file") as File).name).toBe("receipt-two.jpg");
    expect(secondUpload.get("idempotencyKey")).toBe("payment-upload-two");
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`/api/forms/jobs/${jobId}`);
    expect(push).toHaveBeenCalledWith(`/order-system/jobs/${jobId}`);
  });

  it("retries a failed proof upload without creating a duplicate order", async () => {
    const jobId = "5b25574f-e1e4-4b29-927d-c24c5efc4d8b";
    const updatedAt = "2026-08-17T00:00:00.000Z";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        result: "created",
        job: { id: jobId, jobNumber: "08000", updatedAt },
      }), { status: 201, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Upload unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "created" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn()
      .mockReturnValueOnce("manual-create-request-2")
      .mockReturnValueOnce("payment-upload-request-2")
      .mockReturnValueOnce("payment-status-request-2") });

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      endpoint="/api/forms/jobs"
      detailBasePath="/order-system/jobs"
    />);
    fillRequiredManualOrder();
    fireEvent.change(screen.getByLabelText("Payment status"), { target: { value: "paid" } });
    fireEvent.change(screen.getByLabelText("Payment proof"), { target: { files: [
      new File([new Uint8Array([0xff, 0xd8, 0xff])], "receipt.jpg", { type: "image/jpeg" }),
    ] } });
    fireEvent.submit(screen.getByRole("button", { name: "Create production job" }).closest("form")!);

    expect(await screen.findByText(/Created 08000 as Awaiting payment.*upload failed/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();

    const firstUpload = fetchMock.mock.calls[1]?.[1]?.body as FormData;
    fireEvent.click(screen.getByRole("button", { name: "Retry payment proof" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    const retriedUpload = fetchMock.mock.calls[2]?.[1]?.body as FormData;
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/forms/jobs")).toHaveLength(1);
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/forms/jobs/${jobId}/files`);
    expect(retriedUpload.get("idempotencyKey")).toBe(firstUpload.get("idempotencyKey"));
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`/api/forms/jobs/${jobId}`);
    expect(push).toHaveBeenCalledWith(`/order-system/jobs/${jobId}`);
  });

  it("retries a failed payment-status update without recreating or re-uploading", async () => {
    const jobId = "5b25574f-e1e4-4b29-927d-c24c5efc4d8b";
    const updatedAt = "2026-08-17T00:00:00.000Z";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        result: "created",
        job: { id: jobId, jobNumber: "08000", updatedAt },
      }), { status: 201, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "created" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Update unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn()
      .mockReturnValueOnce("manual-create-request-3")
      .mockReturnValueOnce("payment-upload-request-3")
      .mockReturnValueOnce("payment-status-request-3") });

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance
      canUploadFiles
      endpoint="/api/forms/jobs"
      detailBasePath="/order-system/jobs"
    />);
    fillRequiredManualOrder();
    fireEvent.change(screen.getByLabelText("Payment status"), { target: { value: "processing" } });
    fireEvent.change(screen.getByLabelText("Payment proof"), { target: { files: [
      new File([new Uint8Array([0xff, 0xd8, 0xff])], "receipt.jpg", { type: "image/jpeg" }),
    ] } });
    fireEvent.submit(screen.getByRole("button", { name: "Create production job" }).closest("form")!);

    expect(await screen.findByText(/Created 08000 as Awaiting payment.*status update failed/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(push).not.toHaveBeenCalled();

    const firstStatusBody = String(fetchMock.mock.calls[2]?.[1]?.body);
    fireEvent.click(screen.getByRole("button", { name: "Retry payment status" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/forms/jobs")).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => url === `/api/forms/jobs/${jobId}/files`)).toHaveLength(1);
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`/api/forms/jobs/${jobId}`);
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(firstStatusBody);
    expect(push).toHaveBeenCalledWith(`/order-system/jobs/${jobId}`);
  });

  it("marks required manual fields without making both contact fields mandatory", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance manualEntryLayout />);
    for (const label of ["Cust.Name", "DlvryDate", "AmtPayable", "AmtPaid", "Material Cost"]) {
      expect(screen.getByLabelText(label).closest("label")?.querySelector("[data-required-mark]")).not.toBeNull();
    }
    expect(manualGroup("Size").parentElement?.querySelector("[data-required-mark]")).not.toBeNull();
    expect(screen.getByLabelText("DlvryAddr").closest("label")?.querySelector("[data-required-mark]")).toBeNull();
    expect(screen.getByText(/PhoneNo\. or Email: at least one is required/)).toBeInTheDocument();
    expect(screen.getByLabelText("PhoneNo.")).not.toBeRequired();
    expect(screen.getByLabelText("Email", { selector: "input[type=email]" })).not.toBeRequired();
  });

  it.each(["", "   "])("identifies missing contact details before submitting a manual order (%j)", (phone) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Validation fixture" } });
    fireEvent.change(screen.getByLabelText("PhoneNo."), { target: { value: phone } });
    chooseManualOption("Size", "A2");
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("PhoneNo. or Email");
    expect(screen.getByLabelText("PhoneNo.")).toHaveFocus();
    expect(screen.getByLabelText("PhoneNo.")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists missing native required fields when browser validation blocks submission", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout />);
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Size");
    expect(screen.getByRole("alert")).toHaveTextContent("Cust.Name");
    expect(screen.getByRole("alert")).toHaveTextContent("PhoneNo. or Email");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["phone", "email"])("accepts a manual order with only %s contact details", async (contact) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created", job: { id: "validation-fixture-job", jobNumber: "TEST" },
    }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Validation fixture" } });
    chooseManualOption("Size", "A2");
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    fireEvent.change(screen.getByLabelText(contact === "phone" ? "PhoneNo." : "Email", { selector: "input:not([type=radio])" }), {
      target: { value: contact === "phone" ? "0210000000" : "fixture@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(push).toHaveBeenCalledWith("/admin/jobs/validation-fixture-job");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses the approved data-entry section order", () => {
    render(
      <ProductionJobForm
        assignees={assignees}
        canManageFinance
        submittedBy="Ronnie"
        backHref="/order-system"
      />,
    );

    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Record summary",
      "Order info",
      "Product / Size",
      "Payment",
      "Delivery",
      "Customer info",
      "Internal Production Status",
      "Cost / Profit",
    ]);
    expect(screen.getByText("Ronnie")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/order-system");
  });

  it("renders the compact eTeams field set only for Forms manual entry", () => {
    render(
      <ProductionJobForm
        assignees={assignees}
        canManageFinance
        canUploadFiles
        manualEntryLayout
        submittedBy="Ronnie Li"
      />,
    );

    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Product / Size",
      "Payment",
      "Design & Notes",
      "Delivery",
      "Customer info",
      "Shipping / Tracking",
      "Internal Production Status",
      "Cost / Profit",
      "Change log",
    ]);
    expect(screen.getByText("Ronnie Li")).toBeInTheDocument();
    expect(screen.queryByText("operator@example.test")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Web order number")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Product")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Quantity")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Payment status")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Artist fee (NZD)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Artist paid")).not.toBeInTheDocument();
    expect(manualGroup("Size")).toBeInTheDocument();
    expect(screen.getByLabelText("Size Other")).toBeInTheDocument();
    expect(screen.getByLabelText("PaymtProved")).toBeInTheDocument();
    expect(screen.getByLabelText("AmtPayable")).toBeInTheDocument();
    expect(screen.getByLabelText("AmtPaid")).toBeInTheDocument();
    expect(screen.getByLabelText("AmtOwe")).toBeInTheDocument();
    expect(manualGroup("BankRecon")).toBeInTheDocument();
    expect(screen.getByLabelText("Remark")).toBeInTheDocument();
    expect(screen.getByLabelText("DlvryAddr")).toBeInTheDocument();
    expect(screen.getByLabelText("Cust.Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Material Cost")).toBeInTheDocument();
    expect(manualGroup("Assign Artist")).toBeInTheDocument();
    for (const label of ["File Sent", "Download", "Printed", "Completed", "Cust.Notified"]) {
      const control = manualGroup(label);
      expect(within(control).getAllByRole("radio").map((option) => option.parentElement?.textContent)).toEqual(["YES", "NO"]);
      expect(within(control).getByRole("radio", { name: "NO" })).toBeChecked();
    }
    const delivered = manualGroup("Shipped");
    expect(within(delivered).getAllByRole("radio").map((option) => option.parentElement?.textContent)).toEqual(["YES", "NO", "HOLD"]);
    expect(within(delivered).getByRole("radio", { name: "NO" })).toBeChecked();
    expect(screen.queryAllByRole("combobox")).toHaveLength(1);
    expect(screen.getByText("Change history will appear after this manual order is submitted.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit order" })).toBeInTheDocument();
  });

  it("autosaves a changed existing select and shows the exact history change", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-08-21T09:00:00.000Z",
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      canUpdateProductionStatus
      canUpdateDeliveryStatus
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={existingOrder}
    />);

    expect(screen.getByText("Delivered: NO → HOLD")).toBeInTheDocument();
    expect(screen.getByText("Order status: designing → on hold; Customer email updated")).toBeInTheDocument();
    expect(screen.getByText(/Rosemary/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();

    chooseManualOption("Shipped", "HOLD");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      manualStatus: "on_hold",
      milestones: { delivered: false },
    });
  });

  it("autosaves each delivery date change without blur and does not save again on blur", async () => {
    const saved = vi.fn();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated", version: "2026-08-21T09:00:00.000Z" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "updated", version: "2026-08-21T10:00:00.000Z" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout
      endpoint="/api/forms/jobs" existingOrder={existingOrder} onSaved={saved} />);

    const date = screen.getByLabelText("DlvryDate");
    fireEvent.focus(date);
    fireEvent.change(date, { target: { value: "2026-08-29" } });
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/forms/jobs/${existingOrder.id}`);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("PATCH");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      neededDate: "2026-08-29", expectedUpdatedAt: existingOrder.expectedUpdatedAt,
    });

    fireEvent.change(date, { target: { value: "2026-08-30" } });
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({
      neededDate: "2026-08-30", expectedUpdatedAt: "2026-08-21T09:00:00.000Z",
    });
    fireEvent.blur(date);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not autosave an empty delivery date but saves once a valid date is selected", async () => {
    const saved = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "updated", version: "2026-08-21T09:00:00.000Z",
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout
      endpoint="/api/forms/jobs" existingOrder={existingOrder} onSaved={saved} />);

    const date = screen.getByLabelText("DlvryDate");
    fireEvent.focus(date);
    fireEvent.change(date, { target: { value: "" } });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(date, { target: { value: "2026-08-29" } });
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({ neededDate: "2026-08-29" });
  });

  it("filters unchanged values and empty saves before paginating history", () => {
    const same = { field: "printedAt", before: "YES", after: "YES" };
    const audit = [
      { changes: [same] },
      { changes: [], changedFields: [] },
      { changes: [same, { field: "materialCostCents", before: "$0.00", after: "$20.00" }] },
      { changes: [same, { field: "internalNotes" }] },
    ].map((afterSummary, index) => ({
      id: `save-${index}`, action: "production_job.updated", actorName: "Staff",
      createdAt: `22 Dec 2026, 8:13:0${index} am`, afterSummary,
    }));
    render(<ExistingManualEditor assignees={assignees} canManageFinance manualEntryLayout
      existingOrder={{ ...existingOrder, audit: [...audit, ...existingOrder.audit] }} />);
    expect(screen.queryByText(/YES → YES/)).not.toBeInTheDocument();
    expect(screen.queryByText(/8:13:0[01] am/)).not.toBeInTheDocument();
    expect(screen.getByText("Material cost: $0.00 → $20.00")).toBeInTheDocument();
    expect(screen.getByText(/8:13:02 am/)).toBeInTheDocument();
    expect(screen.getByText("Remark updated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "LOAD MORE" })).not.toBeInTheDocument();
  });

  it("shows the exact values in current and legacy history when recorded", () => {
    const audit = [
      {
        afterSummary: { changes: [
          { field: "internalNotes", before: "Collection Friday", after: "Collection Saturday" },
          { field: "amountPayableCents", before: "$150.00", after: "$175.00" },
        ] },
      },
      {
        beforeSummary: { fieldKey: "remark", value: "Old pickup instructions" },
        afterSummary: { fieldKey: "remark", value: "New pickup instructions" },
      },
      {
        beforeSummary: { fieldKey: "remark" },
        afterSummary: { fieldKey: "remark" },
      },
    ].map((entry, index) => ({
      ...entry, id: `change-${index}`, action: "production_job.updated", actorName: "Staff",
      createdAt: `22 Dec 2026, 8:13:0${index} am`,
    }));
    render(<ExistingManualEditor assignees={assignees} canManageFinance manualEntryLayout
      existingOrder={{ ...existingOrder, audit }} />);
    expect(screen.getByText(/Remark: Collection Friday → Collection Saturday/)).toBeInTheDocument();
    expect(screen.getByText(/Amount payable: \$150.00 → \$175.00/)).toBeInTheDocument();
    expect(screen.getByText("Remark: Old pickup instructions → New pickup instructions")).toBeInTheDocument();
    expect(screen.getByText("Remark updated")).toBeInTheDocument();
  });

  it("shows five change-log entries initially and reveals more on request", () => {
    const audit = Array.from({ length: 7 }, (_, index) => ({
      id: `audit-load-${index}`,
      action: "production_job.updated",
      actorName: "Rosemary",
      createdAt: `23 Aug 2026, 12:0${index} pm`,
      beforeSummary: { fieldKey: "delivered", value: `OLD-${index}` },
      afterSummary: { fieldKey: "delivered", value: `NEW-${index}` },
    }));
    render(<ExistingManualEditor
      assignees={assignees}
      canManageFinance={false}
      manualEntryLayout
      endpoint="/api/forms/jobs"
      existingOrder={{ ...existingOrder, audit }}
    />);

    expect(screen.getByRole("heading", { name: "Change log" })).toBeInTheDocument();
    expect(screen.getByText("Delivered: OLD-4 → NEW-4")).toBeInTheDocument();
    expect(screen.queryByText("Delivered: OLD-5 → NEW-5")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "LOAD MORE" }));

    expect(screen.getByText("Delivered: OLD-6 → NEW-6")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "LOAD MORE" })).not.toBeInTheDocument();
  });

  it("submits explicit manual production statuses and maps Shipped HOLD to on hold", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "ec5a34e2-2ca4-4ed7-906a-eb07aa781a03", jobNumber: "08000" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-status-request-0001" });

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance={false}
      manualEntryLayout
    />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Status Customer" } });
    fireEvent.change(screen.getByLabelText("PhoneNo."), { target: { value: "021 000 0000" } });
    chooseManualOption("Size", "A2");
    chooseManualOption("File Sent", "YES");
    chooseManualOption("Shipped", "HOLD");
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      manualStatus: "on_hold",
      fileSent: true,
      downloaded: false,
      printed: false,
      completed: false,
      customerNotified: false,
      delivered: false,
    });
  });

  it("derives the hidden manual product from Size without changing the persisted item contract", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "ec5a34e2-2ca4-4ed7-906a-eb07aa781a03", jobNumber: "08000" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-compact-request-0001" });

    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance={false}
      manualEntryLayout
    />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Ana Customer" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "ana@example.test" } });
    fireEvent.change(screen.getByLabelText("DlvryDate"), { target: { value: "2026-08-28" } });
    chooseManualOption("Size", "A2");
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      webOrderNumber: "",
      items: [{ productTitle: "Canvas", sizeLabel: "A2", quantity: 1 }],
    });
  });

  it.each(["Banner Bundle 200cm", "Banner Bundle 300cm"])("saves %s as a Banner Bundle manual order", async (size) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "ec5a34e2-2ca4-4ed7-906a-eb07aa781a03", jobNumber: "RRM-2026-001" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ProductionJobForm assignees={assignees} canManageFinance={false} manualEntryLayout />);
    fireEvent.change(screen.getByLabelText("Cust.Name"), { target: { value: "Test Customer" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Email" }), { target: { value: "size@example.test" } });
    fireEvent.change(screen.getByLabelText("DlvryDate"), { target: { value: "2026-10-16" } });
    chooseManualOption("Size", size);
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload.items).toEqual([expect.objectContaining({ productTitle: "Banner Bundle", sizeLabel: size, quantity: 1 })]);
  });

  it("offers every approved Canvas and Banner size without Canvas dimension annotations", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);

    const size = screen.getByRole("combobox", { name: "Size" });
    expect(size).toHaveDisplayValue("Please choose");
    expect(within(size).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Please choose",
      "A0",
      "A1",
      "A2",
      "A3",
      "A4",
      "A5",
      "Banner 160cm x 80cm",
      "Banner 200cm x 100cm",
      "PullUpBanner",
      "Banner 300cm x 150cm",
      "Banner Bundle 200cm",
      "Banner Bundle 300cm",
      "Custom Size",
      "Other",
    ]);
  });

  it("hides the unused Design and Notes fields from manual order entry", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);

    expect(screen.queryByRole("heading", { name: "Design & Notes" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Artwork direction")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Item notes")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Design requirements")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Internal notes")).not.toBeInTheDocument();
  });

  it("preserves active legacy customer and delivery fields", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);
    expect(screen.getByLabelText("Web order number")).toBeInTheDocument();
    expect(screen.getByLabelText("Delivery address")).toBeInTheDocument();
    expect(screen.getByLabelText("Customer source")).toHaveTextContent("R&R");
    expect(screen.getByLabelText("Customer source")).toHaveTextContent("WeChat");
    expect(screen.getByLabelText("Delivery method")).toHaveTextContent("Australia shipping");
    expect(screen.getByLabelText("Completed")).toBeInTheDocument();
  });

  it("fills only empty customer fields from a pasted NZ delivery block", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);
    const pasted = "Litea Murtagh\n2/6 Ryburn Road, Mount Wellington, Auckland 1062\n027-7199394\nLiteamurtagh@live.com";
    fireEvent.paste(screen.getByLabelText("Delivery address"), {
      clipboardData: { getData: () => pasted },
    });
    expect(screen.getByLabelText("Customer name")).toHaveValue("Litea Murtagh");
    expect(screen.getByLabelText("Phone")).toHaveValue("+64277199394");
    expect(screen.getByLabelText("Email")).toHaveValue("liteamurtagh@live.com");
    expect(screen.getByLabelText("Delivery address")).toHaveValue(pasted);
  });

  it("does not overwrite existing customer fields when pasting", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Existing Name" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "+64210000000" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "existing@example.com" } });
    const pasted = "New Name\n8 George Street Sydney NSW 2000\n0412 345 678\nnew@example.com";
    fireEvent.paste(screen.getByLabelText("Delivery address"), {
      clipboardData: { getData: () => pasted },
    });
    expect(screen.getByLabelText("Customer name")).toHaveValue("Existing Name");
    expect(screen.getByLabelText("Phone")).toHaveValue("+64210000000");
    expect(screen.getByLabelText("Email")).toHaveValue("existing@example.com");
    expect(screen.getByLabelText("Delivery address")).toHaveValue(pasted);
  });

  it("creates a manual job with safe staff finance defaults and opens the detail", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "ec5a34e2-2ca4-4ed7-906a-eb07aa781a03", jobNumber: "RRM-2026-001" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-job-request-0001" });

    render(<ProductionJobForm assignees={assignees} canManageFinance={false} />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Ana Customer" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.test" } });
    fireEvent.change(screen.getByLabelText("Needed date"), { target: { value: "2026-08-11" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Roll Up Banner" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "PullUpBanner" } });
    fireEvent.click(screen.getByRole("button", { name: "Create production job" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith(
      "/admin/jobs/ec5a34e2-2ca4-4ed7-906a-eb07aa781a03",
    ));
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      customerName: "Ana Customer",
      customerEmail: "ana@example.test",
      manualPaymentStatus: "awaiting_payment",
      amountPayableCents: 0,
      amountPaidCents: 0,
      artistFeeCents: 0,
      materialCostCents: 0,
      webOrderNumber: "",
      deliveryAddress: "",
      paymentReconciliationStatus: "Not checked",
      artistPaid: false,
      completed: false,
      items: [{ productTitle: "Roll Up Banner", sizeLabel: "PullUpBanner", quantity: 1 }],
    });
  });

  it("does not offer Zip as a payment reconciliation status", () => {
    render(<ProductionJobForm assignees={assignees} canManageFinance />);

    expect(screen.queryByRole("option", { name: "ZIP PAY" })).not.toBeInTheDocument();
  });

  it("uses Size other as the saved size when a manual custom size is entered", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "9a781d13-3c8a-4d42-9b5f-54f09328e749", jobNumber: "08001" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-custom-size-0001" });

    render(<ProductionJobForm assignees={assignees} canManageFinance={false} />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Custom Customer" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "021 000 0000" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Wall Banner" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "Custom Size" } });
    fireEvent.change(screen.getByLabelText("Size other"), { target: { value: "Custom 90 × 180 cm" } });
    fireEvent.click(screen.getByRole("button", { name: "Create production job" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload.items).toEqual([
      expect.objectContaining({ sizeLabel: "Custom 90 × 180 cm" }),
    ]);
  });

  it("converts administrator-entered NZD values to cents", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "5b25574f-e1e4-4b29-927d-c24c5efc4d8b", jobNumber: "RRM-2026-002" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-job-request-0002" });

    render(<ProductionJobForm assignees={assignees} canManageFinance />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Mere Customer" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "021 000 0000" } });
    fireEvent.change(screen.getByLabelText("Needed date"), { target: { value: "2026-08-12" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Canvas" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "A2" } });
    fireEvent.change(screen.getByLabelText("Amount payable (NZD)"), { target: { value: "230.50" } });
    fireEvent.change(screen.getByLabelText("Amount paid (NZD)"), { target: { value: "100" } });
    expect(screen.getByLabelText("Amount owing (NZD)")).toHaveValue("130.50");
    fireEvent.change(screen.getByLabelText("Payment reconciliation"), { target: { value: "Arrive" } });
    fireEvent.click(screen.getByLabelText("Artist paid"));
    fireEvent.click(screen.getByRole("button", { name: "Create production job" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload).toMatchObject({
      amountPayableCents: 23050,
      amountPaidCents: 10000,
      paymentReconciliationStatus: "Arrive",
      artistPaid: true,
    });
  });

  it("edits an invoice before saving and submits it with the manual order", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created", job: { id: "5b25574f-e1e4-4b29-927d-c24c5efc4d8b", jobNumber: "08000" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: vi.fn()
      .mockReturnValueOnce("invoice-item-0001")
      .mockReturnValueOnce("manual-job-request-0004") });
    render(<ProductionJobForm assignees={assignees} canManageFinance />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Invoice Customer" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "invoice@example.test" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Canvas" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "A2" } });
    fireEvent.change(screen.getByLabelText("Amount payable (NZD)"), { target: { value: "230.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Invoice" }));
    expect(screen.getByRole("dialog", { name: "Tax invoice preview" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Create production job" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const payload = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(payload.invoiceDraft).toMatchObject({
      reference: "DRAFT", customerName: "Invoice Customer", customerEmail: "invoice@example.test",
      items: [{ code: "A2", description: "Canvas — A2", quantityMilli: 1_000, rateInclGstCents: 23_000 }],
    });
  });

  it("can reuse the mature form inside the dedicated forms portal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      result: "created",
      job: { id: "33f4ea86-4adb-4f89-99bd-37fd5a92eb23", jobNumber: "RRM-2026-003" },
    }), { status: 201, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("crypto", { randomUUID: () => "manual-job-request-0003" });
    render(<ProductionJobForm
      assignees={assignees}
      canManageFinance={false}
      endpoint="/api/forms/jobs"
      detailBasePath="/forms/jobs"
    />);
    fireEvent.change(screen.getByLabelText("Customer name"), { target: { value: "Portal Customer" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "021 123 123" } });
    fireEvent.change(screen.getByLabelText("Product"), { target: { value: "Canvas" } });
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "A2" } });
    fireEvent.click(screen.getByRole("button", { name: "Create production job" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/forms/jobs", expect.any(Object)));
    expect(push).toHaveBeenCalledWith("/forms/jobs/33f4ea86-4adb-4f89-99bd-37fd5a92eb23");
  });
});
