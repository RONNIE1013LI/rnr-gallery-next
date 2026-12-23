"use client";

import { aucklandCalendarDay } from "@/domain/auckland-time";
import Image from "next/image";
import { ClipboardEvent, FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuChevronLeft, LuChevronRight, LuX } from "react-icons/lu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClientId } from "@/lib/client-id";
import { parseCustomerBlock } from "@/domain/forms/customer-block-parser";
import { OrderVoucherPanel } from "@/components/forms/order-voucher-panel";
import { FORM_OPTION_SETS } from "@/domain/forms/forms-parity";
import type { InvoiceBusiness } from "@/server/invoices/invoice-business";
import type { ProductionFileSummary } from "@/server/production/production-proof-service";
import { InvoicePanel } from "./invoice-panel";
import { InvoiceWorkspace, invoiceRequestDraft, type InvoiceWorkspaceDraft } from "./invoice-workspace";
import { MoneyCentsInput } from "./money-cents-input";
import styles from "./admin.module.css";

export type ProductionAssignee = Readonly<{
  id: string;
  name: string;
  email: string;
}>;
export type ProductionFormField = Readonly<{
  id: string;
  label: string;
  fieldType: "text" | "textarea" | "number" | "date" | "select" | "radio";
  options: readonly string[];
  required: boolean;
}>;

export type ExistingProductionOrder = Readonly<{
  id: string;
  source?: "manual" | "web";
  products?: readonly Readonly<{ productTitle: string; quantity: number; size: string; sizeOther: string }>[];
  jobNumber: string;
  expectedUpdatedAt: string;
  submittedAt: string;
  updatedAt: string;
  submittedBy: string;
  size: string;
  sizeOther: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerSource: string;
  urgent: boolean;
  pinnedAt?: string | null;
  neededDate: string;
  deliveryMethod: string;
  deliveryAddress: string;
  trackingCarrier?: string | null;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  paymentReconciliationStatus: string;
  assignedUserId: string | null;
  internalNotes: string;
  manualStatus: string;
  paymentStatus?: string;
  amountPayableCents: number;
  amountPaidCents: number;
  materialCostCents: number;
  milestones: Readonly<{
    fileSent: boolean;
    downloaded: boolean;
    printed: boolean;
    completed: boolean;
    customerNotified: boolean;
    delivered: boolean;
  }>;
  audit: readonly Readonly<{
    id: string;
    action: string;
    actorName: string;
    createdAt: string;
    beforeSummary?: Readonly<Record<string, unknown>> | null;
    afterSummary?: Readonly<Record<string, unknown>> | null;
  }>[];
}>;

type Props = Readonly<{
  assignees: readonly ProductionAssignee[];
  canManageFinance: boolean;
  canUploadFiles?: boolean;
  productTitles?: readonly string[];
  customFields?: readonly ProductionFormField[];
  endpoint?: string;
  detailBasePath?: string;
  invoiceBusiness?: InvoiceBusiness;
  submittedBy?: string;
  backHref?: string;
  manualEntryLayout?: boolean;
  existingOrder?: ExistingProductionOrder;
  existingPaymentProofs?: readonly ProductionFileSummary[];
  canDeleteFiles?: boolean;
  canEdit?: boolean;
  canPin?: boolean;
  canViewInvoice?: boolean;
  canGenerateVoucher?: boolean;
  canUpdateProductionStatus?: boolean;
  canUpdateDeliveryStatus?: boolean;
  showTrackingForWebOrder?: boolean;
  canDeleteJob?: boolean;
  invoicePdfBase?: string;
  onSaved?: () => void;
  onDeleted?: () => void;
  onBack?: () => void;
}>;

type PaymentFinanceSnapshot = Readonly<{
  manualPaymentStatus: string;
  amountPayableCents: number;
  amountPaidCents: number;
  artistFeeCents: number;
  materialCostCents: number;
}>;

type PaymentRecovery = Readonly<{
  jobId: string;
  jobNumber: string;
  updatedAt: string;
  proofs: readonly Readonly<{ proof: File; uploadIdempotencyKey: string }>[];
  nextProofIndex: number;
  statusIdempotencyKey: string | null;
  desiredFinance: PaymentFinanceSnapshot;
  phase: "upload_proof" | "update_payment_status";
}>;

type PendingPaymentProof = Readonly<{
  id: number;
  file: File;
  previewUrl: string | null;
}>;

type PaymentProofViewerItem = Readonly<{
  key: string;
  name: string;
  src: string;
}>;

function PaymentProofLightbox({
  images,
  initialKey,
  onClose,
}: Readonly<{
  images: readonly PaymentProofViewerItem[];
  initialKey: string;
  onClose: () => void;
}>) {
  const initialIndex = Math.max(0, images.findIndex((image) => image.key === initialKey));
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onCloseRef.current();
      if (event.key === "ArrowLeft") setActiveIndex((current) => (current - 1 + images.length) % images.length);
      if (event.key === "ArrowRight") setActiveIndex((current) => (current + 1) % images.length);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [images.length]);

  const activeImage = images[activeIndex] ?? images[0];
  if (!activeImage || typeof document === "undefined") return null;

  function move(delta: number) {
    setActiveIndex((current) => (current + delta + images.length) % images.length);
  }

  return createPortal(
    <div className={styles.paymentProofLightboxOverlay}>
      <section className={styles.paymentProofLightboxDialog} role="dialog" aria-modal="true" aria-label="Payment proof viewer">
        <div className={styles.paymentProofLightboxImage}>
          <Image src={activeImage.src} alt={`Payment proof ${activeImage.name}`} fill sizes="100vw" unoptimized priority />
        </div>
        <button ref={closeButtonRef} type="button" className={styles.paymentProofLightboxClose} aria-label="Close payment proof viewer" onClick={onClose}>
          <LuX aria-hidden="true" />
        </button>
        {images.length > 1 ? <>
          <button type="button" className={`${styles.paymentProofLightboxArrow} ${styles.paymentProofLightboxPrevious}`} aria-label="Previous payment proof" onClick={() => move(-1)}>
            <LuChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className={`${styles.paymentProofLightboxArrow} ${styles.paymentProofLightboxNext}`} aria-label="Next payment proof" onClick={() => move(1)}>
            <LuChevronRight aria-hidden="true" />
          </button>
        </> : null}
      </section>
    </div>,
    document.body,
  );
}

type ManualChoice = Readonly<{ value: string; label: string }>;

const manualBankChoices: readonly ManualChoice[] = [
  "Not checked", "Arrive", "Afterpay", "Stripe", "Wise", "waitting..",
  "Checked1", "Checked2", "Checked3", "Checked4", "Checked5", "Checked6", "Other",
].map((value) => ({ value, label: value }));

const manualDeliveryChoices: readonly ManualChoice[] = [
  { value: "pickup", label: "Pick up" },
  { value: "delivery", label: "Delivery" },
  { value: "post", label: "Post" },
  { value: "email", label: "Email" },
  { value: "courier", label: "Courier" },
  { value: "australia_shipping", label: "Australia Shipping" },
  { value: "other", label: "Other" },
];

const manualCarrierChoices = ["Aramex NZ", "NZ Couriers", "NZ Post", "DHL"] as const;

const manualCustomerSourceChoices: readonly ManualChoice[] = [
  { value: "phone", label: "Phone" },
  { value: "messenger", label: "Messenger" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "market", label: "Market" },
  { value: "walk_in", label: "Walk in" },
  { value: "other", label: "Other" },
  { value: "rnr", label: "R&R" },
  { value: "wechat", label: "WeChat" },
];

const manualYesNoChoices: readonly ManualChoice[] = [
  { value: "yes", label: "YES" },
  { value: "no", label: "NO" },
];

function RequiredMark() {
  return <span className={styles.requiredMark} data-required-mark aria-hidden="true" />;
}

function ManualChoiceRow({
  label,
  name,
  defaultValue,
  choices,
  disabled = false,
  required = false,
}: Readonly<{
  label: string;
  name: string;
  defaultValue: string;
  choices: readonly ManualChoice[];
  disabled?: boolean;
  required?: boolean;
}>) {
  return <div className={styles.manualChoiceRow}>
    <span>{required ? <RequiredMark /> : null}{label}</span>
    <div className={styles.manualChoiceOptions} role="radiogroup" aria-label={label}>
      {(defaultValue && !choices.some((choice) => choice.value === defaultValue) ? [...choices, { value: defaultValue, label: defaultValue }] : choices).map((choice) => <label
        className={styles.manualChoiceOption}
        data-field={name}
        data-value={choice.value}
        key={choice.value}
      >
        <input
          type="radio"
          name={name}
          value={choice.value}
          defaultChecked={choice.value === defaultValue}
          disabled={disabled}
          required={required}
        />
        <span>{choice.label}</span>
      </label>)}
    </div>
  </div>;
}

const fallbackInvoiceBusiness: InvoiceBusiness = Object.freeze({
  name: "R&R Gallery",
  address: "11 Para Close\nFairview Heights\nAuckland 0632\nNew Zealand",
  email: "customerservice@rnrgallery.com",
  phone: "+64 21 023 48948",
  website: "https://rnrgallery.com/",
  gstNumber: "125-796-389",
  bankAccount: "04-2021-0317735-07",
});

function defaultNeededDate() {
  const date = aucklandCalendarDay(new Date());
  let businessDays = 0;
  while (businessDays < 5) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) businessDays += 1;
  }
  return date.toISOString().slice(0, 10);
}

function cents(value: FormDataEntryValue | null) {
  const amount = Number(String(value ?? "0"));
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Enter valid non-negative NZD amounts.");
  return Math.round(amount * 100);
}

function manualProductTitle(size: string) {
  if (/^A[0-5]$/.test(size)) return "Canvas";
  if (size === "PullUpBanner") return "Roll Up Banner";
  if (size.startsWith("Banner Bundle ")) return "Banner Bundle";
  if (size.startsWith("Banner ")) return "Wall Banner";
  return "Manual custom order";
}

function auditLabel(value: string) {
  return value.replaceAll(".", "_").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const auditFieldLabels: Readonly<Record<string, string>> = Object.freeze({
  assignedUserId: "Assigned artist",
  amountPaidCents: "Amount paid",
  amountPayableCents: "Amount payable",
  artistFeeCents: "Artist fee",
  artistPaidAt: "Artist paid",
  completedAt: "Completed",
  customerName: "Customer name",
  customerEmail: "Customer email",
  customerPhone: "Customer phone",
  customerSource: "Customer source",
  deliveryAddress: "Delivery address",
  deliveryMethod: "Delivery method",
  delivered: "Delivered",
  deliveredAt: "Delivered",
  downloadedAt: "Download",
  fileSentAt: "File sent",
  internalNotes: "Remark",
  remark: "Remark",
  items: "Product / size",
  manualPaymentStatus: "Payment status",
  manualStatus: "Order status",
  materialCostCents: "Material cost",
  neededDate: "Delivery date",
  paymentReconciliationStatus: "Bank reconciliation",
  pinnedAt: "Pin status",
  printedAt: "Printed",
  customerNotifiedAt: "Customer notified",
});

const privateAuditFields = new Set([
  "customerName", "customerEmail", "customerPhone", "assignedUserId",
  "deliveryAddress", "designRequirements",
]);

function auditFieldLabel(field: string) {
  return auditFieldLabels[field] ?? auditLabel(field);
}

function summaryField(summary: Readonly<Record<string, unknown>> | null | undefined) {
  return typeof summary?.fieldKey === "string" ? summary.fieldKey : null;
}

function auditDescription(entry: ExistingProductionOrder["audit"][number]) {
  const beforeField = summaryField(entry.beforeSummary);
  const afterField = summaryField(entry.afterSummary);
  if (beforeField && beforeField === afterField) {
    if (privateAuditFields.has(beforeField) ||
      (!("value" in (entry.beforeSummary ?? {})) && !("value" in (entry.afterSummary ?? {})))) return `${auditFieldLabel(beforeField)} updated`;
    const before = String(entry.beforeSummary?.value ?? "—");
    const after = String(entry.afterSummary?.value ?? "—");
    if (before === after) return null;
    return `${auditFieldLabel(beforeField)}: ${before} → ${after}`;
  }
  const changes = entry.afterSummary?.changes;
  if (Array.isArray(changes) && changes.length) {
    return changes.map((change) => {
      if (!change || typeof change !== "object" || typeof (change as { field?: unknown }).field !== "string") return null;
      const detail = change as { field: string; before?: unknown; after?: unknown };
      if (privateAuditFields.has(detail.field) || (!("before" in detail) && !("after" in detail))) return `${auditFieldLabel(detail.field)} updated`;
      if (detail.before === detail.after) return null;
      return `${auditFieldLabel(detail.field)}: ${String(detail.before ?? "—")} → ${String(detail.after ?? "—")}`;
    }).filter(Boolean).join("; ");
  }
  const changedFields = entry.afterSummary?.changedFields;
  if (Array.isArray(changedFields) && changedFields.every((field) => typeof field === "string")) {
    if (!changedFields.length) return null;
    return `Changed: ${changedFields.map(auditFieldLabel).join(", ")}`;
  }
  if (Array.isArray(changes) && !changes.length) return null;
  return auditLabel(entry.action);
}

export function ProductionJobForm({
  assignees,
  canManageFinance,
  canUploadFiles = false,
  productTitles = [],
  customFields = [],
  endpoint = "/api/admin/jobs",
  detailBasePath = "/admin/jobs",
  invoiceBusiness = fallbackInvoiceBusiness,
  submittedBy = "Current operator",
  backHref = "/admin/jobs",
  manualEntryLayout = false,
  existingOrder,
  existingPaymentProofs = [],
  canDeleteFiles = false,
  canEdit = true,
  canPin = false,
  canViewInvoice = canManageFinance,
  canGenerateVoucher = false,
  canUpdateProductionStatus = true,
  canUpdateDeliveryStatus = true,
  showTrackingForWebOrder = false,
  canDeleteJob = false,
  invoicePdfBase = "/api/admin/invoices",
  onSaved,
  onDeleted,
  onBack,
}: Props) {
  const isWebOrder = existingOrder?.source === "web";
  const paidWebOrder = isWebOrder && existingOrder.paymentStatus === "paid" && existingOrder.manualStatus !== "cancelled";
  const canAdjustWebPrice = paidWebOrder && canManageFinance;
  const savedWebPaid = useRef(existingOrder?.amountPaidCents);
  const savedWebPayable = useRef(existingOrder?.amountPayableCents);
  const canEditTracking = !isWebOrder || showTrackingForWebOrder;
  const router = useRouter();
  const [itemKeys, setItemKeys] = useState([0]);
  const [nextItemKey, setNextItemKey] = useState(1);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [paymentProofError, setPaymentProofError] = useState("");
  const [paymentProofs, setPaymentProofs] = useState<readonly PendingPaymentProof[]>([]);
  const [paymentRecovery, setPaymentRecovery] = useState<PaymentRecovery | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState("");
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const showVoucher = manualEntryLayout && existingOrder && canGenerateVoucher;
  const [persistedInvoiceId, setPersistedInvoiceId] = useState("");
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceWorkspaceDraft | null>(null);
  const [amountPayableCents, setAmountPayableCents] = useState(existingOrder?.amountPayableCents ?? 0);
  const [amountPaidCents, setAmountPaidCents] = useState(existingOrder?.amountPaidCents ?? 0);
  const balanceCents = amountPayableCents - amountPaidCents;
  const hasWebCredit = paidWebOrder && balanceCents < 0;
  const [artistFeeCents, setArtistFeeCents] = useState(0);
  const [materialCostCents, setMaterialCostCents] = useState(existingOrder?.materialCostCents ?? 0);
  const [savedPaymentProofs, setSavedPaymentProofs] = useState(() => existingPaymentProofs.filter((file) => file.kind === "payment_proof"));
  const [viewingPaymentProofKey, setViewingPaymentProofKey] = useState<string | null>(null);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(existingOrder?.expectedUpdatedAt ?? "");
  const [pinnedAt, setPinnedAt] = useState(existingOrder?.pinnedAt ?? null);
  const [shipped, setShipped] = useState(Boolean(existingOrder?.milestones.delivered));
  const pinRequestInFlight = useRef(false);
  const pinOnNextSave = useRef<boolean | null>(null);
  const [visibleAuditCount, setVisibleAuditCount] = useState(5);
  const historyEntries = existingOrder?.audit.flatMap((entry) => {
    const description = auditDescription(entry);
    return description ? [{ entry, description }] : [];
  }) ?? [];
  const formRef = useRef<HTMLFormElement>(null);
  const customerNameRef = useRef<HTMLInputElement>(null);
  const customerEmailRef = useRef<HTMLInputElement>(null);
  const customerPhoneRef = useRef<HTMLInputElement>(null);
  const deliveryMethodRef = useRef<HTMLSelectElement>(null);
  const deliveryAddressRef = useRef<HTMLTextAreaElement>(null);
  const paymentProofRef = useRef<HTMLInputElement>(null);
  const paymentProofsRef = useRef<readonly PendingPaymentProof[]>([]);
  const focusedValues = useRef(new WeakMap<EventTarget, string>());
  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextPaymentProofId = useRef(1);
  const operatorName = existingOrder?.submittedBy ?? submittedBy;
  const visibleSubmittedBy = operatorName.includes("@") ? "Current operator" : operatorName.trim() || "Current operator";
  const formDisabled = pending || Boolean(existingOrder && !canEdit);

  useEffect(() => () => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    for (const proof of paymentProofsRef.current) {
      if (proof.previewUrl) URL.revokeObjectURL(proof.previewUrl);
    }
  }, []);

  function fieldValue(target: EventTarget) {
    if (target instanceof HTMLInputElement && target.type === "checkbox") return String(target.checked);
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return target.value;
    return "";
  }

  function requestAutoSave(delay = 0) {
    if (!existingOrder || !canEdit || pending || paymentRecovery) return;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => {
      autoSaveTimer.current = null;
      if (formRef.current?.checkValidity()) formRef.current.requestSubmit();
    }, delay);
  }

  async function togglePinned() {
    if (!existingOrder || !canPin || pending || shipped || pinRequestInFlight.current) return;
    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
      if (!formRef.current?.checkValidity()) {
        setFeedback("Save or correct the current changes before pinning this order.");
        return;
      }
      pinOnNextSave.current = !pinnedAt;
      formRef.current.requestSubmit();
      return;
    }
    pinRequestInFlight.current = true;
    setPending(true);
    setFeedback("");
    try {
      const response = await fetch(`${endpoint}/${existingOrder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt,
          idempotencyKey: createClientId(),
          pinned: !pinnedAt,
        }),
      });
      const result = await response.json().catch(() => null) as {
        error?: string;
        version?: string;
        pinnedAt?: string | null;
        deliveredAt?: string | null;
      } | null;
      if (!response.ok || !result?.version) {
        throw new Error(result?.error || "The order pin could not be saved.");
      }
      setExpectedUpdatedAt(result.version);
      setPinnedAt(result.pinnedAt ?? null);
      setShipped(Boolean(result.deliveredAt));
      onSaved?.();
    } catch (error) {
      try {
        const response = await fetch(`${endpoint}/${existingOrder.id}`, { headers: { Accept: "application/json" } });
        if (response.ok) {
          const body = await response.json() as { detail?: { job?: { pinnedAt?: string | null; deliveredAt?: string | null; updatedAt?: string } } };
          if (body.detail?.job) {
            setPinnedAt(body.detail.job.pinnedAt ?? null);
            setShipped(Boolean(body.detail.job.deliveredAt));
            if (body.detail.job.updatedAt) setExpectedUpdatedAt(body.detail.job.updatedAt);
          }
        }
      } catch {
        // Keep the last confirmed state if the refresh is unavailable.
      }
      setFeedback(error instanceof Error ? error.message : "The order pin could not be saved.");
    } finally {
      pinRequestInFlight.current = false;
      setPending(false);
    }
  }

  function pasteCustomerDetails(event: ClipboardEvent<HTMLTextAreaElement>) {
    const textValue = event.clipboardData.getData("text/plain");
    if (!textValue.includes("\n")) return;
    event.preventDefault();
    const deliveryMethod = formRef.current
      ? String(new FormData(formRef.current).get("deliveryMethod") ?? "post")
      : deliveryMethodRef.current?.value ?? "post";
    const parsed = parseCustomerBlock(textValue, deliveryMethod);
    if (deliveryAddressRef.current) deliveryAddressRef.current.value = textValue;
    const filled: string[] = [];
    if (!isWebOrder && parsed.customerName && customerNameRef.current && !customerNameRef.current.value.trim()) {
      customerNameRef.current.value = parsed.customerName;
      filled.push("name");
    }
    if (!isWebOrder && parsed.customerPhone && customerPhoneRef.current && !customerPhoneRef.current.value.trim()) {
      customerPhoneRef.current.value = parsed.customerPhone;
      filled.push("phone");
    }
    if (!isWebOrder && parsed.customerEmail && customerEmailRef.current && !customerEmailRef.current.value.trim()) {
      customerEmailRef.current.value = parsed.customerEmail;
      filled.push("email");
    }
    setPasteFeedback(filled.length
      ? `Filled ${filled.join(", ")}; check the delivery address before submitting.`
      : "No empty customer fields were changed; check the delivery address before submitting.");
  }

  function selectPaymentProofs(files: FileList | readonly File[]) {
    setPaymentProofError("");
    const additions = Array.from(files).filter((file) => file.size > 0).map((file) => ({
      id: nextPaymentProofId.current++,
      file,
      previewUrl: file.type.startsWith("image/") && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : null,
    }));
    setPaymentProofs((current) => {
      const next = [...current, ...additions];
      paymentProofsRef.current = next;
      return next;
    });
    if (existingOrder && additions.length) {
      void saveExistingPaymentProofs(additions);
    }
  }

  async function saveExistingPaymentProofs(proofs: readonly PendingPaymentProof[]) {
    if (!existingOrder) return;
    setPending(true);
    for (const proof of proofs) {
      try {
        const [saved] = await uploadProofFiles(existingOrder.id, [{
          proof: proof.file,
          uploadIdempotencyKey: createClientId(),
        }]);
        if (!saved) throw new Error("The payment proof could not be uploaded.");
        setSavedPaymentProofs((current) => [...current, saved]);
        setPaymentProofs((current) => {
          const next = current.filter((candidate) => candidate.id !== proof.id);
          paymentProofsRef.current = next;
          return next;
        });
        if (proof.previewUrl) URL.revokeObjectURL(proof.previewUrl);
      } catch (error) {
        setPaymentProofError(error instanceof Error ? error.message : "The payment proof could not be uploaded.");
        break;
      }
    }
    setPending(false);
  }

  function removePaymentProof(id: number) {
    setPaymentProofs((current) => {
      const removed = current.find((proof) => proof.id === id);
      if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);
      const next = current.filter((proof) => proof.id !== id);
      paymentProofsRef.current = next;
      return next;
    });
    setPaymentProofError("");
  }

  function openInvoice() {
    if (existingOrder) {
      setInvoiceOpen(true);
      return;
    }
    if (!formRef.current) return;
    if (!invoiceDraft) {
      const form = new FormData(formRef.current);
      const today = aucklandCalendarDay(new Date());
      const due = new Date(today);
      due.setUTCDate(due.getUTCDate() + 7);
      const firstItemKey = itemKeys[0] ?? 0;
      const product = String(form.get(`item-${firstItemKey}-product`) ?? "").trim();
      const size = String(form.get(`item-${firstItemKey}-size-other`) ?? "").trim()
        || String(form.get(`item-${firstItemKey}-size`) ?? "").trim();
      setInvoiceDraft({
        invoiceDate: today.toISOString().slice(0, 10), dueDate: due.toISOString().slice(0, 10), reference: "DRAFT",
        businessName: invoiceBusiness.name, businessAddress: invoiceBusiness.address,
        businessEmail: invoiceBusiness.email, businessPhone: invoiceBusiness.phone,
        businessWebsite: invoiceBusiness.website, gstNumber: invoiceBusiness.gstNumber,
        bankAccount: invoiceBusiness.bankAccount,
        customerName: String(form.get("customerName") ?? ""),
        customerEmail: String(form.get("customerEmail") ?? ""),
        customerAddress: String(form.get("deliveryAddress") ?? ""),
        deliveryAddress: String(form.get("deliveryAddress") ?? ""),
        discountCents: 0, notes: "Thank you for your business!", terms: "Payment is due within 7 days.",
        items: [{ key: createClientId(), code: size || "PRD", description: [product, size].filter(Boolean).join(" — ") || "Order item", quantityMilli: 1_000, rateInclGstCents: canManageFinance ? cents(form.get("amountPayable")) : 0 }],
      });
    }
    setInvoiceOpen(true);
  }

  async function deleteSavedPaymentProof(file: ProductionFileSummary) {
    if (!existingOrder || !window.confirm("Delete this payment proof? This cannot be undone.")) return;
    setPending(true);
    setPaymentProofError("");
    try {
      const response = await fetch(`${endpoint}/${existingOrder.id}/files/${file.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || "The payment proof could not be deleted.");
      setSavedPaymentProofs((current) => current.filter((candidate) => candidate.id !== file.id));
    } catch (error) {
      setPaymentProofError(error instanceof Error ? error.message : "The payment proof could not be deleted.");
    } finally {
      setPending(false);
    }
  }

  async function deleteExistingManualOrder() {
    if (!existingOrder || !canDeleteJob) return;
    if (!window.confirm(
      `Permanently delete manual order ${existingOrder.jobNumber}? Its invoice and attached files will also be deleted.`,
    )) return;
    setPending(true);
    setFeedback("");
    try {
      const response = await fetch(`${endpoint}/${existingOrder.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedJobNumber: existingOrder.jobNumber,
          idempotencyKey: createClientId(),
        }),
      });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || "The order could not be deleted.");
      if (onDeleted) onDeleted();
      else {
        router.push(backHref);
        router.refresh();
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "The order could not be deleted.");
    } finally {
      setPending(false);
    }
  }

  async function uploadProofFiles(jobId: string, proofs: readonly Readonly<{ proof: File; uploadIdempotencyKey: string }>[]) {
    const uploaded: ProductionFileSummary[] = [];
    for (const current of proofs) {
      const uploadBody = new FormData();
      uploadBody.set("kind", "payment_proof");
      uploadBody.set("idempotencyKey", current.uploadIdempotencyKey);
      uploadBody.set("file", current.proof);
      const response = await fetch(`${endpoint}/${jobId}/files`, { method: "POST", body: uploadBody });
      const result = await response.json().catch(() => null) as { error?: string; file?: ProductionFileSummary } | null;
      if (!response.ok) throw new Error(result?.error || "The payment proof could not be uploaded.");
      if (!result?.file) throw new Error("The payment proof upload response was incomplete.");
      uploaded.push(result.file);
    }
    return uploaded;
  }

  async function uploadPaymentProof(recovery: PaymentRecovery) {
    const current = recovery.proofs[recovery.nextProofIndex];
    if (!current) return;
    const uploadBody = new FormData();
    uploadBody.set("kind", "payment_proof");
    uploadBody.set("idempotencyKey", current.uploadIdempotencyKey);
    uploadBody.set("file", current.proof);
    const response = await fetch(`${endpoint}/${recovery.jobId}/files`, {
      method: "POST",
      body: uploadBody,
    });
    const result = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(result?.error || "The payment proof could not be uploaded.");
  }

  async function updatePaymentStatus(recovery: PaymentRecovery) {
    if (!recovery.updatedAt || !recovery.statusIdempotencyKey) {
      throw new Error("The saved order version is unavailable.");
    }
    const response = await fetch(`${endpoint}/${recovery.jobId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: recovery.updatedAt,
        idempotencyKey: recovery.statusIdempotencyKey,
        finance: recovery.desiredFinance,
      }),
    });
    const result = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(result?.error || "The payment status could not be updated.");
  }

  function openCreatedJob(recovery: PaymentRecovery) {
    setPaymentRecovery(null);
    setFeedback(`Created ${recovery.jobNumber}. Opening details…`);
    router.push(`${detailBasePath}/${recovery.jobId}`);
  }

  async function continuePaymentRecovery(recovery: PaymentRecovery) {
    let nextRecovery = recovery;
    if (recovery.phase === "upload_proof") {
      while (nextRecovery.nextProofIndex < nextRecovery.proofs.length) {
        try {
          await uploadPaymentProof(nextRecovery);
        } catch {
          setPaymentRecovery(nextRecovery);
          setFeedback(`Created ${nextRecovery.jobNumber} as Awaiting payment. Payment proof upload failed. Retry the same order.`);
          setPending(false);
          return;
        }
        nextRecovery = { ...nextRecovery, nextProofIndex: nextRecovery.nextProofIndex + 1 };
        setPaymentRecovery(nextRecovery);
      }
      if (!recovery.statusIdempotencyKey) {
        openCreatedJob(nextRecovery);
        return;
      }
      nextRecovery = { ...nextRecovery, phase: "update_payment_status" };
      setPaymentRecovery(nextRecovery);
    }
    try {
      await updatePaymentStatus(nextRecovery);
    } catch {
      setPaymentRecovery(nextRecovery);
      setFeedback(`Created ${nextRecovery.jobNumber} as Awaiting payment. Payment status update failed. Retry the same order.`);
      setPending(false);
      return;
    }
    openCreatedJob(nextRecovery);
  }

  async function retryPaymentRecovery() {
    if (!paymentRecovery) return;
    setPending(true);
    setFeedback("");
    await continuePaymentRecovery(paymentRecovery);
  }

  function validateFields(form: HTMLFormElement, focusFirst = false) {
    const invalid = new Map<string, { label: string; control: HTMLElement }>();
    for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea")) {
      if (!control.willValidate || (control.validity.valid && (!control.required || control.value.trim()))) continue;
      const label = control.getAttribute("aria-label")
        || control.closest('[role="radiogroup"]')?.getAttribute("aria-label")
        || (control.type === "radio" ? control.closest("fieldset")?.querySelector("legend")?.textContent : null)
        || control.labels?.[0]?.querySelector("span")?.textContent
        || control.name;
      invalid.set(control.name, { label: label.trim(), control });
    }
    if (!isWebOrder && customerPhoneRef.current && customerEmailRef.current &&
      !customerPhoneRef.current.value.trim() && !customerEmailRef.current.value.trim()) {
      invalid.set("customerContact", {
        label: manualEntryLayout ? "PhoneNo. or Email (at least one)" : "Phone or Email (at least one)",
        control: customerPhoneRef.current,
      });
    }
    setInvalidFields([...invalid.keys()]);
    setFeedback(invalid.size ? `Please complete or correct: ${[...invalid.values()].map((field) => field.label).join(", ")}.` : "");
    if (focusFirst) invalid.values().next().value?.control.focus();
    return invalid.size === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (paymentRecovery) {
      pinOnNextSave.current = null;
      return;
    }
    if (!validateFields(event.currentTarget, true)) {
      pinOnNextSave.current = null;
      return;
    }
    setPending(true);
    setFeedback("");
    setPaymentProofError("");
    try {
      const form = new FormData(event.currentTarget);
      const selectedPaymentProofs = paymentProofs.map((proof) => proof.file);
      const hasPaymentProof = selectedPaymentProofs.length > 0 || savedPaymentProofs.length > 0;
      const payableCents = canManageFinance ? amountPayableCents : 0;
      const paidCents = canManageFinance ? amountPaidCents : 0;
      const finalPaymentStatus = manualEntryLayout
        ? hasPaymentProof && paidCents > 0
          ? paidCents === payableCents ? "paid" : "processing"
          : "awaiting_payment"
        : canManageFinance
          ? String(form.get("manualPaymentStatus") ?? "awaiting_payment")
          : "awaiting_payment";
      const requiresPaymentProof = !isWebOrder && (finalPaymentStatus === "processing" || finalPaymentStatus === "paid");
      if (requiresPaymentProof && !hasPaymentProof) {
        pinOnNextSave.current = null;
        setPaymentProofError(`Attach the payment proof before marking this order as ${finalPaymentStatus}.`);
        setPending(false);
        return;
      }
      const oversizedProof = selectedPaymentProofs.find((proof) => proof.size > 25 * 1024 * 1024);
      if (oversizedProof) {
        pinOnNextSave.current = null;
        setPaymentProofError(`${oversizedProof.name} must be 25 MB or smaller.`);
        setPending(false);
        return;
      }
      const desiredFinance = {
        manualPaymentStatus: finalPaymentStatus,
        amountPayableCents: payableCents,
        amountPaidCents: paidCents,
        artistFeeCents: canManageFinance ? artistFeeCents : 0,
        materialCostCents: canManageFinance ? materialCostCents : 0,
      };
      const createIdempotencyKey = createClientId();
      const proofUploads = selectedPaymentProofs.map((proof) => ({
        proof,
        uploadIdempotencyKey: createClientId(),
      }));
      const statusIdempotencyKey = requiresPaymentProof ? createClientId() : null;
      const customerName = String(form.get("customerName") ?? "");
      const customerEmail = String(form.get("customerEmail") ?? "");
      const deliveryAddress = String(form.get("deliveryAddress") ?? "");
      const submittedInvoice = invoiceDraft ? invoiceRequestDraft({
        ...invoiceDraft,
        customerName: invoiceDraft.customerName || customerName,
        customerEmail: invoiceDraft.customerEmail || customerEmail,
        customerAddress: invoiceDraft.customerAddress || deliveryAddress,
        deliveryAddress: invoiceDraft.deliveryAddress || deliveryAddress,
      }) : undefined;
      const manualMilestoneEnabled = (name: string) => manualEntryLayout
        ? form.get(name) === "yes"
        : form.get(name) === "on";
      const deliveredSelection = canUpdateDeliveryStatus
        ? String(form.get("delivered") ?? "no")
        : existingOrder?.manualStatus === "on_hold"
          ? "hold"
          : existingOrder?.milestones.delivered
            ? "yes"
            : "no";
      const body = {
        idempotencyKey: createIdempotencyKey,
        customerName,
        customerEmail,
        customerPhone: String(form.get("customerPhone") ?? ""),
        customerSource: String(form.get("customerSource") ?? "other"),
        webOrderNumber: String(form.get("webOrderNumber") ?? ""),
        urgent: form.get("urgent") === "on",
        neededDate: String(form.get("neededDate") ?? ""),
        deliveryMethod: String(form.get("deliveryMethod") ?? "post"),
          deliveryAddress,
          trackingCarrier: String(form.get("trackingCarrier") ?? "").trim() || null,
          trackingNumber: String(form.get("trackingNumber") ?? "").trim() || null,
          trackingUrl: String(form.get("trackingUrl") ?? "").trim() || null,
        paymentReconciliationStatus: canManageFinance
          ? String(form.get("paymentReconciliationStatus") ?? "Not checked")
          : "Not checked",
        assignedUserId: String(form.get("assignedUserId") ?? "") || null,
        designRequirements: String(form.get("designRequirements") ?? ""),
        internalNotes: String(form.get("internalNotes") ?? ""),
        manualStatus: manualEntryLayout && deliveredSelection === "hold"
          ? "on_hold"
          : existingOrder?.manualStatus === "on_hold"
            ? "new"
            : existingOrder?.manualStatus ?? String(form.get("manualStatus") ?? "new"),
        manualPaymentStatus: requiresPaymentProof ? "awaiting_payment" : finalPaymentStatus,
        amountPayableCents: desiredFinance.amountPayableCents,
        amountPaidCents: desiredFinance.amountPaidCents,
        artistFeeCents: desiredFinance.artistFeeCents,
        materialCostCents: desiredFinance.materialCostCents,
        artistPaid: canManageFinance && form.get("artistPaid") === "on",
        fileSent: manualMilestoneEnabled("fileSent"),
        downloaded: manualMilestoneEnabled("downloaded"),
        printed: manualMilestoneEnabled("printed"),
        customerNotified: manualMilestoneEnabled("customerNotified"),
        delivered: manualMilestoneEnabled("delivered"),
        completed: manualMilestoneEnabled("completed"),
        customFields: customFields.map((field) => ({
          fieldId: field.id,
          value: String(form.get(`custom-${field.id}`) ?? ""),
        })),
        items: (manualEntryLayout ? [0] : itemKeys).map((key) => ({
          productTitle: manualEntryLayout
            ? manualProductTitle(String(form.get(`item-${key}-size`) ?? ""))
            : String(form.get(`item-${key}-product`) ?? ""),
          sizeLabel: String(form.get(`item-${key}-size-other`) ?? "").trim()
            || String(form.get(`item-${key}-size`) ?? ""),
          quantity: Number(form.get(`item-${key}-quantity`) ?? 1),
          designText: String(form.get(`item-${key}-design`) ?? ""),
          notes: String(form.get(`item-${key}-notes`) ?? ""),
        })),
        ...(submittedInvoice ? { invoiceDraft: submittedInvoice } : {}),
      };
      if (existingOrder) {
        await uploadProofFiles(existingOrder.id, proofUploads);
        const updateBody = {
          expectedUpdatedAt,
          idempotencyKey: createIdempotencyKey,
          ...(pinOnNextSave.current !== null ? { pinned: pinOnNextSave.current } : {}),
          ...(!isWebOrder ? {
            customerName: body.customerName,
            customerEmail: body.customerEmail,
            customerPhone: body.customerPhone,
          } : {}),
          customerSource: body.customerSource,
          urgent: body.urgent,
          neededDate: body.neededDate,
          deliveryMethod: body.deliveryMethod,
          deliveryAddress: body.deliveryAddress,
          ...(canEditTracking ? {
            trackingCarrier: body.trackingCarrier,
            trackingNumber: body.trackingNumber,
            trackingUrl: body.trackingUrl,
          } : {}),
          assignedUserId: body.assignedUserId,
          internalNotes: body.internalNotes,
          ...(canUpdateDeliveryStatus && !isWebOrder ? { manualStatus: body.manualStatus } : {}),
          ...(canManageFinance ? {
            paymentReconciliationStatus: body.paymentReconciliationStatus,
            ...(!isWebOrder ? { finance: desiredFinance } : {}),
            ...(canAdjustWebPrice && paidCents !== savedWebPaid.current ? { webPaidCents: paidCents } : {}),
            ...(canAdjustWebPrice && payableCents !== savedWebPayable.current ? { webPayableCents: payableCents } : {}),
          } : {}),
          ...((canUpdateProductionStatus || canUpdateDeliveryStatus) ? { milestones: {
            ...(canUpdateProductionStatus ? {
            fileSent: body.fileSent,
            downloaded: body.downloaded,
            printed: body.printed,
            customerNotified: body.customerNotified,
            completed: body.completed,
            } : {}),
            ...(canUpdateDeliveryStatus ? { delivered: body.delivered } : {}),
          } } : {}),
          ...(!isWebOrder ? { items: body.items } : {}),
        };
        const updateResponse = await fetch(`${endpoint}/${existingOrder.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updateBody),
        });
        const updateResult = await updateResponse.json().catch(() => null) as { error?: string; version?: string; pinnedAt?: string | null; deliveredAt?: string | null } | null;
        if (!updateResponse.ok) throw new Error(updateResult?.error || "The order could not be saved.");
        pinOnNextSave.current = null;
        if (canAdjustWebPrice) {
          savedWebPayable.current = payableCents;
          savedWebPaid.current = paidCents;
        }
        if (updateResult?.version) setExpectedUpdatedAt(updateResult.version);
        setPinnedAt(updateResult?.pinnedAt ?? null);
        setShipped(Boolean(updateResult?.deliveredAt));
        for (const proof of paymentProofsRef.current) {
          if (proof.previewUrl) URL.revokeObjectURL(proof.previewUrl);
        }
        paymentProofsRef.current = [];
        setPaymentProofs([]);
        setFeedback("");
        onSaved?.();
        setPending(false);
        return;
      }
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null) as {
        error?: string;
        job?: { id?: string; jobNumber?: string; updatedAt?: string };
      } | null;
      if (!response.ok || !result?.job?.id) {
        throw new Error(result?.error || "The production job could not be created.");
      }
      if (proofUploads.length) {
        const recovery: PaymentRecovery = {
          jobId: result.job.id,
          jobNumber: result.job.jobNumber ?? "production job",
          updatedAt: result.job.updatedAt ?? "",
          proofs: proofUploads,
          nextProofIndex: 0,
          statusIdempotencyKey,
          desiredFinance,
          phase: "upload_proof",
        };
        setPaymentRecovery(recovery);
        await continuePaymentRecovery(recovery);
        return;
      }
      setFeedback(`Created ${result.job.jobNumber ?? "production job"}. Opening details…`);
      router.push(`${detailBasePath}/${result.job.id}`);
    } catch (error) {
      pinOnNextSave.current = null;
      setFeedback(error instanceof Error ? error.message : "The production job could not be created.");
      setPending(false);
    }
  }

  function addItem() {
    setItemKeys((current) => [...current, nextItemKey]);
    setNextItemKey((current) => current + 1);
  }

  const paymentProofViewerImages: readonly PaymentProofViewerItem[] = [
    ...savedPaymentProofs.flatMap((proof) => proof.mediaType.startsWith("image/") && existingOrder ? [{
      key: `saved:${proof.id}`,
      name: proof.originalName,
      src: `${endpoint}/${existingOrder.id}/files/${proof.id}`,
    }] : []),
    ...paymentProofs.flatMap((proof) => proof.previewUrl ? [{
      key: `pending:${proof.id}`,
      name: proof.file.name,
      src: proof.previewUrl,
    }] : []),
  ];

  return (
    <>
    <form
      ref={formRef}
      className={`${styles.productionForm} ${manualEntryLayout ? styles.manualEntryForm : ""} ${manualEntryLayout && !existingOrder ? styles.manualEntryCreateForm : ""}`}
      onSubmit={submit}
      data-validation-errors={invalidFields.length > 0 || undefined}
      onInvalidCapture={(event) => validateFields(event.currentTarget)}
      onFocusCapture={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-voucher-controls]")) return;
        if (existingOrder) focusedValues.current.set(event.target, fieldValue(event.target));
      }}
      onBlurCapture={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-voucher-controls]")) return;
        if (!existingOrder || event.target instanceof HTMLSelectElement ||
          (event.target instanceof HTMLInputElement && ["checkbox", "date", "file", "radio"].includes(event.target.type))) return;
        if (focusedValues.current.get(event.target) !== fieldValue(event.target)) requestAutoSave();
      }}
      onChangeCapture={(event) => {
        if (event.target instanceof Element && event.target.closest("[data-voucher-controls]")) return;
        if (event.target instanceof HTMLSelectElement ||
          (event.target instanceof HTMLInputElement && ["checkbox", "date", "radio"].includes(event.target.type))) requestAutoSave();
      }}
    >
      <div className={styles.formUtilityBar}>
        <div className={styles.formUtilityTitle}>
          <span>Data entry</span>
          {existingOrder && canPin ? <button
            type="button"
            className={styles.pinOrderToggle}
            aria-label={pinnedAt ? "Unpin order" : "Pin order"}
            aria-pressed={Boolean(pinnedAt)}
            disabled={pending || shipped}
            onClick={() => void togglePinned()}
          >{pinnedAt ? "Pinned" : "Normal"}</button> : null}
        </div>
        {showVoucher ? <div className={styles.formUtilityVoucherSlot}>
          <button type="button" disabled={pending} aria-expanded={voucherOpen} aria-controls="order-voucher-panel"
            onClick={() => setVoucherOpen((open) => !open)}>Generate voucher</button>
        </div> : null}
        <div>
          {canViewInvoice && !isWebOrder ? <button type="button" onClick={openInvoice} disabled={pending}>Invoice</button> : null}
          {!manualEntryLayout ? onBack ? <button type="button" onClick={onBack}>Back</button> : <Link href={backHref}>Back</Link> : null}
        </div>
      </div>

      {showVoucher && voucherOpen ? <div id="order-voucher-panel" data-voucher-controls><OrderVoucherPanel jobId={existingOrder.id} /></div> : null}

      <p className={styles.fieldHint}><RequiredMark />Required field. Phone and Email require at least one.</p>
      <section className={styles.formPanel}>
        {!manualEntryLayout ? <div className={styles.formSectionHeading}>
          <div><span>01</span><h2>Record summary</h2></div>
          <p>The numeric order ID is assigned when this record is saved.</p>
        </div> : null}
        <dl className={styles.formRecordSummary}>
          <div><dt>Submitted by</dt><dd>{visibleSubmittedBy}</dd></div>
          <div><dt>Ref No.</dt><dd>{existingOrder?.jobNumber ?? "—"}</dd></div>
          <div><dt>Submitted at</dt><dd>{existingOrder?.submittedAt ?? "—"}</dd></div>
          <div><dt>Updated at</dt><dd>{existingOrder?.updatedAt ?? "—"}</dd></div>
        </dl>
      </section>

      {manualEntryLayout ? <>
        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Product / Size</h2></div></div>
          <div className={styles.manualFieldRows}>
            {(isWebOrder ? existingOrder.products ?? [] : [{ size: existingOrder?.size ?? "", sizeOther: existingOrder?.sizeOther ?? "" }]).map((product, index) => <div key={index} className={styles.manualFieldRows}>
              {isWebOrder && "productTitle" in product ? <p className={styles.fieldHint}>{product.productTitle} × {product.quantity}</p> : null}
              <ManualChoiceRow label="Size" name={`item-${index}-size`} defaultValue={product.size}
                choices={FORM_OPTION_SETS.size.map((size) => ({ value: size, label: size }))}
                required disabled={formDisabled || isWebOrder} />
              <label><span>Size Other</span><input name={`item-${index}-size-other`} defaultValue={product.sizeOther} maxLength={190} disabled={formDisabled || isWebOrder} /></label>
            </div>)}
          </div>
        </section>

        {canManageFinance || (isWebOrder && canViewInvoice) ? <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Payment</h2></div></div>
          <div className={styles.manualFieldRows}>
            {canUploadFiles ? <div className={styles.manualFileRow}><span>PaymtProved</span><div>
              <input className={styles.paymentProofFileInput} ref={paymentProofRef} name="paymentProof" type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" aria-label="PaymtProved" aria-describedby="payment-proof-help payment-proof-error" onChange={(event) => selectPaymentProofs(event.currentTarget.files ?? [])} disabled={formDisabled} />
              {savedPaymentProofs.length || paymentProofs.length ? <div className={styles.paymentProofPreviewGrid}>
                {savedPaymentProofs.map((proof) => <article className={styles.paymentProofPreviewCard} key={proof.id}>
                  {proof.mediaType.startsWith("image/") && existingOrder ? <button type="button" className={styles.paymentProofPreviewMedia} aria-label={`View payment proof ${proof.originalName}`} onClick={() => setViewingPaymentProofKey(`saved:${proof.id}`)}><Image src={`${endpoint}/${existingOrder.id}/files/${proof.id}`} alt={`Payment proof ${proof.originalName}`} fill sizes="120px" unoptimized /></button> : <div className={styles.paymentProofPreviewMedia}><span>PDF</span></div>}
                  {canDeleteFiles && canEdit ? <button type="button" className={styles.paymentProofDeleteButton} aria-label={`Delete ${proof.originalName}`} disabled={pending} onClick={(event) => { event.preventDefault(); void deleteSavedPaymentProof(proof); }}><span aria-hidden="true">×</span></button> : null}
                </article>)}
                {paymentProofs.map((proof) => <article className={styles.paymentProofPreviewCard} key={proof.id}>
                  {proof.previewUrl ? <button type="button" className={styles.paymentProofPreviewMedia} aria-label={`View payment proof ${proof.file.name}`} onClick={() => setViewingPaymentProofKey(`pending:${proof.id}`)}><Image src={proof.previewUrl} alt={`Payment proof ${proof.file.name}`} fill sizes="120px" unoptimized /></button> : <div className={styles.paymentProofPreviewMedia}><span>PDF</span></div>}
                  <button type="button" className={styles.paymentProofDeleteButton} aria-label={`Remove ${proof.file.name}`} disabled={pending} onClick={(event) => {
                    event.preventDefault();
                    removePaymentProof(proof.id);
                  }}><span aria-hidden="true">×</span></button>
                </article>)}</div> : null}
              <small id="payment-proof-help" className={styles.fieldHint}>Choose any number of JPG, PNG, WebP, HEIC, HEIF or PDF files. Maximum 25 MB each.</small>
              {paymentProofError ? <p id="payment-proof-error" className={styles.fieldHint} role="alert">{paymentProofError}</p> : null}
            </div></div> : null}
            <label><span><RequiredMark />AmtPayable</span><MoneyCentsInput ariaLabel="AmtPayable" name="amountPayable" cents={amountPayableCents} onCentsChange={setAmountPayableCents} required disabled={formDisabled || (isWebOrder && !canAdjustWebPrice)} /></label>
            <label><span><RequiredMark />AmtPaid</span><MoneyCentsInput ariaLabel="AmtPaid" name="amountPaid" cents={amountPaidCents} onCentsChange={setAmountPaidCents} required disabled={formDisabled || (isWebOrder && !canAdjustWebPrice)} /></label>
            <label><span>{hasWebCredit ? "Credit" : "AmtOwe"}</span><input value={((hasWebCredit ? -balanceCents : Math.max(0, balanceCents)) / 100).toFixed(2)} readOnly aria-readonly="true" /></label>
            {paidWebOrder ? <small className={styles.fieldHint}>Internal adjustment only. No automatic charge, refund or invoice change.</small> : null}
            <ManualChoiceRow label="BankRecon" name="paymentReconciliationStatus" defaultValue={existingOrder?.paymentReconciliationStatus ?? "Not checked"} choices={manualBankChoices} disabled={formDisabled || !canManageFinance} />
          </div>
        </section> : null}

        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Design &amp; Notes</h2></div></div>
          <div className={styles.manualFieldRows}>
            <label><span>Remark</span><textarea name="internalNotes" defaultValue={existingOrder?.internalNotes ?? ""} rows={5} maxLength={10000} disabled={formDisabled} /></label>
          </div>
        </section>

        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Delivery</h2></div></div>
          <div className={styles.manualFieldRows}>
            <ManualChoiceRow label="Urgent?" name="urgent" defaultValue={existingOrder?.urgent ? "on" : "no"} choices={[{ value: "no", label: "Normal" }, { value: "on", label: "Urgent" }]} disabled={formDisabled} />
            <ManualChoiceRow label="DlvryMethod" name="deliveryMethod" defaultValue={existingOrder?.deliveryMethod ?? "post"} choices={manualDeliveryChoices} disabled={formDisabled} />
            <label><span><RequiredMark />DlvryDate</span><input className={styles.manualContentControl} name="neededDate" type="date" defaultValue={existingOrder?.neededDate ?? defaultNeededDate()} required disabled={formDisabled} /></label>
            <label><span>DlvryAddr</span><div><textarea ref={deliveryAddressRef} name="deliveryAddress" defaultValue={existingOrder?.deliveryAddress ?? ""} rows={5} maxLength={5000} onPaste={pasteCustomerDetails} disabled={formDisabled} />{pasteFeedback ? <p className={styles.fieldHint} role="status">{pasteFeedback}</p> : null}</div></label>
          </div>
        </section>

        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Customer info</h2></div></div>
          <div className={styles.manualFieldRows}>
            <ManualChoiceRow label="CustSource" name="customerSource" defaultValue={existingOrder?.customerSource ?? "messenger"} choices={manualCustomerSourceChoices} disabled={formDisabled} />
            <label><span><RequiredMark />Cust.Name</span><input ref={customerNameRef} name="customerName" defaultValue={existingOrder?.customerName ?? ""} required maxLength={190} disabled={formDisabled || isWebOrder} /></label>
            <label><span>{!isWebOrder ? <RequiredMark /> : null}PhoneNo.</span><input ref={customerPhoneRef} name="customerPhone" aria-describedby="customer-contact-help" aria-invalid={invalidFields.includes("customerContact") || undefined} defaultValue={existingOrder?.customerPhone ?? ""} type="tel" maxLength={80} disabled={formDisabled || isWebOrder} /></label>
            <label><span>{!isWebOrder ? <RequiredMark /> : null}Email</span><input ref={customerEmailRef} name="customerEmail" aria-describedby="customer-contact-help" aria-invalid={invalidFields.includes("customerContact") || undefined} defaultValue={existingOrder?.customerEmail ?? ""} type="email" maxLength={320} disabled={formDisabled || isWebOrder} /></label>
          </div>
          <p id="customer-contact-help" className={styles.fieldHint}><RequiredMark />PhoneNo. or Email: at least one is required.</p>
        </section>

        {canEditTracking ? <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Shipping / Tracking</h2></div></div>
          <div className={styles.manualFieldRows}>
            <label><span>Carrier</span><select name="trackingCarrier" defaultValue={existingOrder?.trackingCarrier ?? ""} disabled={formDisabled}>
              <option value="">Select carrier</option>
              {existingOrder?.trackingCarrier && !manualCarrierChoices.includes(existingOrder.trackingCarrier as typeof manualCarrierChoices[number]) ? <option value={existingOrder.trackingCarrier}>{existingOrder.trackingCarrier}</option> : null}
              {manualCarrierChoices.map((carrier) => <option key={carrier} value={carrier}>{carrier}</option>)}
            </select></label>
            <label><span>Tracking number</span><input name="trackingNumber" defaultValue={existingOrder?.trackingNumber ?? ""} maxLength={190} disabled={formDisabled} /></label>
            <label><span>Tracking URL</span><input name="trackingUrl" type="url" defaultValue={existingOrder?.trackingUrl ?? ""} maxLength={2_000} disabled={formDisabled} /></label>
          </div>
        </section> : null}

        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Internal Production Status</h2></div></div>
          <div className={styles.manualFieldRows}>
            <ManualChoiceRow label="Assign Artist" name="assignedUserId" defaultValue={existingOrder?.assignedUserId ?? ""} choices={[{ value: "", label: "NO" }, ...assignees.map((person) => ({ value: person.id, label: person.name }))]} disabled={formDisabled} />
            {([ ["fileSent", "File Sent"], ["downloaded", "Download"], ["printed", "Printed"], ["completed", "Completed"], ["customerNotified", "Cust.Notified"] ] as const).map(([name, text]) => <ManualChoiceRow key={name} label={text} name={name} defaultValue={existingOrder?.milestones[name] ? "yes" : "no"} choices={manualYesNoChoices} disabled={formDisabled || !canUpdateProductionStatus} />)}
            <ManualChoiceRow label="Shipped" name="delivered" defaultValue={existingOrder?.manualStatus === "on_hold" ? "hold" : existingOrder?.milestones.delivered ? "yes" : "no"} choices={isWebOrder ? manualYesNoChoices : [...manualYesNoChoices, { value: "hold", label: "HOLD" }]} disabled={formDisabled || !canUpdateDeliveryStatus} />
          </div>
        </section>

        {canManageFinance || (isWebOrder && canViewInvoice) ? <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Cost / Profit</h2></div></div>
          <div className={styles.manualFieldRows}><label><span><RequiredMark />Material Cost</span><MoneyCentsInput ariaLabel="Material Cost" name="materialCost" cents={materialCostCents} onCentsChange={setMaterialCostCents} required disabled={formDisabled || isWebOrder} /></label></div>
          <input name="artistFee" type="hidden" value="0" />
        </section> : null}

        {!isWebOrder ? <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><h2>Change log</h2></div></div>
          {historyEntries.length ? <>
            <div className={styles.timeline}>{historyEntries.slice(0, visibleAuditCount).map(({ entry, description }) => <article key={entry.id}><strong className={styles.historyDescription}>{description}</strong><small>{entry.actorName} · {entry.createdAt}</small></article>)}</div>
            {visibleAuditCount < historyEntries.length ? <button
              type="button"
              className={styles.historyLoadMore}
              onClick={() => setVisibleAuditCount((count) => count + 5)}
            >LOAD MORE</button> : null}
          </> : <p className={styles.mutedText}>Change history will appear after this manual order is submitted.</p>}
        </section> : null}
      </> : <>

      <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}><div><span>02</span><h2>Order info</h2></div></div>
        <div className={styles.formGrid}>
          <label><span>Web order number</span><input name="webOrderNumber" maxLength={190} disabled={pending} /></label>
        </div>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}>
          <div><span>03</span><h2>Product / Size</h2></div>
          <button className={styles.secondaryAdminButton} type="button" onClick={addItem} disabled={pending || itemKeys.length >= 20}>Add item</button>
        </div>
        <datalist id="rnr-production-products">
          {productTitles.map((title) => <option key={title} value={title} />)}
        </datalist>
        <div className={styles.productionItems}>
          {itemKeys.map((key, index) => (
            <fieldset className={styles.productionItem} key={key}>
              <legend>Item {index + 1}</legend>
              {itemKeys.length > 1 ? <button type="button" className={styles.removeItemButton} onClick={() => setItemKeys((current) => current.filter((itemKey) => itemKey !== key))}>Remove</button> : null}
              <div className={styles.formGrid}>
                <label><span><RequiredMark />Product</span><input name={`item-${key}-product`} list="rnr-production-products" required maxLength={190} disabled={pending} /></label>
                <label><span><RequiredMark />Size</span><select name={`item-${key}-size`} defaultValue="" required disabled={pending}>
                  <option value="" disabled>Please choose</option>
                  {FORM_OPTION_SETS.size.map((size) => <option key={size} value={size}>{size}</option>)}
                </select></label>
                <label><span>Size other</span><input name={`item-${key}-size-other`} maxLength={190} placeholder="Only if the standard size does not apply" disabled={pending} /></label>
                <label className={styles.shortField}><span><RequiredMark />Quantity</span><input name={`item-${key}-quantity`} type="number" min={1} max={100} defaultValue={1} required disabled={pending} /></label>
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      {canManageFinance ? (
        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><span>04</span><h2>Payment</h2></div><p>Restricted to authorised finance staff.</p></div>
          <div className={styles.formGrid}>
            <label><span>Payment status</span><select name="manualPaymentStatus" defaultValue="awaiting_payment" disabled={pending}>{["awaiting_payment", "processing", "paid", "failed", "cancelled", "refunded"].map((status) => <option value={status} key={status}>{status.replaceAll("_", " ")}</option>)}</select></label>
            <label><span><RequiredMark />Amount payable (NZD)</span><MoneyCentsInput ariaLabel="Amount payable (NZD)" name="amountPayable" cents={amountPayableCents} onCentsChange={setAmountPayableCents} required disabled={pending} /></label>
            <label><span><RequiredMark />Amount paid (NZD)</span><MoneyCentsInput ariaLabel="Amount paid (NZD)" name="amountPaid" cents={amountPaidCents} onCentsChange={setAmountPaidCents} required disabled={pending} /></label>
            <label><span>Amount owing (NZD)</span><input value={(Math.max(0, amountPayableCents - amountPaidCents) / 100).toFixed(2)} readOnly aria-readonly="true" /></label>
            <label><span>Payment reconciliation</span><select name="paymentReconciliationStatus" defaultValue="Not checked" disabled={pending}>{["Not checked", "Arrive", "Afterpay", "Stripe", "Wise", "waitting..", "Checked1", "Checked2", "Checked3", "Checked4", "Checked5", "Checked6", "Other"].map((status) => <option value={status} key={status}>{status}</option>)}</select></label>
          </div>
          {canUploadFiles ? <div className={styles.formGrid}>
            <div className={styles.fullField}>
              <label><span>Payment proof</span><input
                ref={paymentProofRef}
                name="paymentProof"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf"
                aria-describedby="payment-proof-help payment-proof-error"
                onChange={(event) => selectPaymentProofs(event.currentTarget.files ?? [])}
                disabled={pending}
              /></label>
              <small id="payment-proof-help" className={styles.fieldHint}>JPG, PNG, WebP, HEIC, HEIF or PDF. Maximum 25 MB.</small>
              {paymentProofError ? <p id="payment-proof-error" className={styles.fieldHint} role="alert">{paymentProofError}</p> : null}
            </div>
          </div> : null}
        </section>
      ) : null}

      <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}><div><span>{canManageFinance ? "05" : "04"}</span><h2>Delivery</h2></div></div>
        <div className={styles.formGrid}>
          <label className={styles.checkboxField}><input name="urgent" type="checkbox" disabled={pending} /><span>Urgent order confirmed with customer</span></label>
          <label><span>Delivery method</span><select ref={deliveryMethodRef} name="deliveryMethod" defaultValue="post" disabled={pending}>
            <option value="post">Post</option><option value="pickup">Pickup</option>
            <option value="delivery">Delivery</option><option value="courier">Courier</option>
            <option value="australia_shipping">Australia shipping</option><option value="email">Email</option><option value="other">Other</option>
          </select></label>
          <label><span><RequiredMark />Needed date</span><input name="neededDate" type="date" defaultValue={defaultNeededDate()} required disabled={pending} /></label>
          <label className={styles.fullField}><span>Delivery address</span><textarea ref={deliveryAddressRef} name="deliveryAddress" rows={5} maxLength={5000} onPaste={pasteCustomerDetails} disabled={pending} /></label>
          {pasteFeedback ? <p className={`${styles.fieldHint} ${styles.fullField}`} role="status">{pasteFeedback}</p> : null}
        </div>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}><div><span>{canManageFinance ? "06" : "05"}</span><h2>Customer info</h2></div><p>Pasting a full customer block into Delivery address fills only empty fields.</p></div>
        <div className={styles.formGrid}>
          <label><span>Customer source</span><select name="customerSource" defaultValue="messenger" disabled={pending}>
            <option value="phone">Phone</option><option value="messenger">Messenger</option><option value="email">Email</option>
            <option value="whatsapp">WhatsApp</option><option value="instagram">Instagram</option><option value="tiktok">TikTok</option>
            <option value="market">Market</option><option value="walk_in">Walk in</option><option value="other">Other</option>
            <option value="rnr">R&amp;R</option><option value="wechat">WeChat</option>
          </select></label>
          <label><span><RequiredMark />Customer name</span><input ref={customerNameRef} name="customerName" required maxLength={190} disabled={pending} /></label>
          <label><span>{!isWebOrder ? <RequiredMark /> : null}Phone</span><input ref={customerPhoneRef} name="customerPhone" aria-describedby="customer-contact-help" aria-invalid={invalidFields.includes("customerContact") || undefined} type="tel" maxLength={80} disabled={pending} /></label>
          <label><span>{!isWebOrder ? <RequiredMark /> : null}Email</span><input ref={customerEmailRef} name="customerEmail" aria-describedby="customer-contact-help" aria-invalid={invalidFields.includes("customerContact") || undefined} type="email" maxLength={320} disabled={pending} /></label>
        </div>
        <p id="customer-contact-help" className={styles.fieldHint}><RequiredMark />Phone or Email: at least one is required.</p>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}><div><span>{canManageFinance ? "07" : "06"}</span><h2>Internal Production Status</h2></div></div>
        <div className={styles.formGrid}>
          <label><span>Assign to</span><select name="assignedUserId" defaultValue="" disabled={pending}><option value="">Unassigned</option>{assignees.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.email}</option>)}</select></label>
          <label><span>Production status</span><select name="manualStatus" defaultValue="new" disabled={pending}>{["new", "designing", "awaiting_customer", "ready_to_print", "printing", "on_hold", "shipped", "completed", "cancelled"].map((status) => <option value={status} key={status}>{status.replaceAll("_", " ")}</option>)}</select></label>
          <label className={styles.checkboxField}><input name="completed" type="checkbox" disabled={pending} /><span>Completed</span></label>
        </div>
      </section>

      {canManageFinance ? (
        <section className={styles.formPanel}>
          <div className={styles.formSectionHeading}><div><span>08</span><h2>Cost / Profit</h2></div><p>Restricted to authorised finance staff.</p></div>
          <div className={styles.formGrid}>
            <label><span><RequiredMark />Artist fee (NZD)</span><MoneyCentsInput ariaLabel="Artist fee (NZD)" name="artistFee" cents={artistFeeCents} onCentsChange={setArtistFeeCents} required disabled={pending} /></label>
            <label><span><RequiredMark />Material cost (NZD)</span><MoneyCentsInput ariaLabel="Material cost (NZD)" name="materialCost" cents={materialCostCents} onCentsChange={setMaterialCostCents} required disabled={pending} /></label>
            <label className={styles.checkboxField}><input name="artistPaid" type="checkbox" disabled={pending} /><span>Artist paid</span></label>
          </div>
        </section>
      ) : null}

      {customFields.length ? <section className={styles.formPanel}>
        <div className={styles.formSectionHeading}><div><span>{canManageFinance ? "09" : "07"}</span><h2>Custom information</h2></div><p>Additional studio fields configured by an administrator.</p></div>
        <div className={styles.formGrid}>{customFields.map((field) => {
          const name = `custom-${field.id}`;
          if (field.fieldType === "textarea") return <label className={styles.fullField} key={field.id}><span>{field.required ? <RequiredMark /> : null}{field.label}</span><textarea name={name} rows={3} required={field.required} maxLength={10000} disabled={pending} /></label>;
          if (field.fieldType === "select") return <label key={field.id}><span>{field.required ? <RequiredMark /> : null}{field.label}</span><select name={name} required={field.required} defaultValue="" disabled={pending}><option value="">Select…</option>{field.options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
          if (field.fieldType === "radio") return <fieldset className={styles.productionItem} key={field.id}><legend>{field.required ? <RequiredMark /> : null}{field.label}</legend>{field.options.map((option) => <label className={styles.checkboxField} key={option}><input type="radio" name={name} value={option} required={field.required} disabled={pending} /><span>{option}</span></label>)}</fieldset>;
          return <label key={field.id}><span>{field.required ? <RequiredMark /> : null}{field.label}</span><input name={name} type={field.fieldType} required={field.required} maxLength={field.fieldType === "text" ? 10000 : undefined} disabled={pending} /></label>;
        })}</div>
      </section> : null}
      </>}

      <div className={styles.formSubmitBar}>
        <p aria-live="polite" role={invalidFields.length ? "alert" : undefined}>{feedback}</p>
        {existingOrder && canDeleteJob ? <button
          type="button"
          className={styles.dangerButton}
          aria-label={`Delete order ${existingOrder.jobNumber}`}
          disabled={pending}
          onClick={() => void deleteExistingManualOrder()}
        >Delete order</button> : null}
        {paymentRecovery ? <button type="button" onClick={retryPaymentRecovery} disabled={pending}>
          {pending
            ? "Retrying…"
            : paymentRecovery.phase === "upload_proof" ? "Retry payment proof" : "Retry payment status"}
        </button> : null}
        {canEdit && !existingOrder ? <button type="submit" disabled={pending || Boolean(paymentRecovery)}>{pending ? "Creating…" : manualEntryLayout ? "Submit order" : "Create production job"}</button> : null}
      </div>
    </form>
    {isWebOrder && canViewInvoice ? <div className={`${styles.productionDetail} ${styles.sharedOrderInvoice}`}>
      <InvoicePanel jobId={existingOrder.id} jobApiBase={endpoint} invoicePdfBase={invoicePdfBase} canEdit={canManageFinance} />
    </div> : null}
    {viewingPaymentProofKey ? <PaymentProofLightbox
      key={viewingPaymentProofKey}
      images={paymentProofViewerImages}
      initialKey={viewingPaymentProofKey}
      onClose={() => setViewingPaymentProofKey(null)}
    /> : null}
    {!existingOrder && invoiceOpen && invoiceDraft ? <InvoiceWorkspace draft={invoiceDraft} onChange={setInvoiceDraft} onClose={() => setInvoiceOpen(false)} /> : null}
    {existingOrder && invoiceOpen ? <div
      className={`${styles.invoiceWorkspaceOverlay} ${styles.persistedInvoiceOverlay}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit invoice INV-${existingOrder.jobNumber}`}
    >
      <header className={styles.invoiceWorkspaceHeader}>
        <div><strong>Invoice</strong><span>INV-{existingOrder.jobNumber}</span></div>
        <div>
          {persistedInvoiceId ? <a className={styles.invoiceWorkspaceDownload} href={`${invoicePdfBase}/${persistedInvoiceId}/pdf`}>Download PDF</a> : null}
          <button type="button" onClick={() => setInvoiceOpen(false)}>Close</button>
        </div>
      </header>
      <div className={styles.persistedInvoiceOverlayBody}>
        <InvoicePanel
          jobId={existingOrder.id}
          jobApiBase={endpoint}
          invoicePdfBase={invoicePdfBase}
          canEdit={canManageFinance && canEdit}
          hideDownload
          onInvoiceLoaded={setPersistedInvoiceId}
        />
      </div>
    </div> : null}
    </>
  );
}
