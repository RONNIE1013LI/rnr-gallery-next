"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { LuFilter } from "react-icons/lu";
import { aucklandDateInput } from "@/domain/auckland-time";

import {
  parseFormWorkbenchQuery,
  type FormFilterCondition,
  type FormFilterField,
  type FormFilterGroup,
  type FormFilterOperator,
} from "@/server/forms/forms-workbench-service";
import styles from "./forms.module.css";
import { useContainedDialog } from "./use-contained-dialog";

type FilterKind = "text" | "date" | "number" | "boolean" | "select" | "user";
type FilterOption = Readonly<{ value: string; label: string }>;
const MAX_FILTER_CONDITIONS = 20;
type DraftFilterCondition = Readonly<{
  field: FormFilterField | "";
  operator: FormFilterOperator;
  value: string | readonly string[];
}>;
type FilterDefinition = Readonly<{
  value: FormFilterField;
  label: string;
  kind: FilterKind;
  options?: readonly FilterOption[];
  finance?: boolean;
  contact?: boolean;
  paymentProof?: boolean;
}>;

export type FormsFilterCustomField = Readonly<{
  id: string;
  label: string;
  fieldType: "text" | "textarea" | "number" | "date" | "select" | "radio";
  options: readonly string[];
  section: string;
}>;

const yesNo: readonly FilterOption[] = [{ value: "true", label: "Yes" }, { value: "false", label: "No" }];
const deliveryMethods: readonly FilterOption[] = [
    { value: "post", label: "Post" }, { value: "pickup", label: "Pick up" },
    { value: "delivery", label: "Delivery" }, { value: "email", label: "Email" },
    { value: "courier", label: "Courier" }, { value: "australia_shipping", label: "Australia Shipping" },
    { value: "other", label: "Other" },
  ];
const customerSources: readonly FilterOption[] = [
    { value: "rnr", label: "R&R" }, { value: "web", label: "Web" },
    { value: "market", label: "Market" }, { value: "email", label: "Email" },
    { value: "instagram", label: "IG" }, { value: "tiktok", label: "TikTok" },
    { value: "whatsapp", label: "Whatsapp" }, { value: "wechat", label: "WeChat" },
    { value: "phone", label: "Phone" }, { value: "messenger", label: "Messenger" },
    { value: "walk_in", label: "Walk in" }, { value: "other", label: "Other" },
  ];
const orderStatuses = ["new", "designing", "awaiting_customer", "ready_to_print", "printing", "on_hold", "shipped", "completed", "cancelled"]
  .map((value) => ({ value, label: value.replaceAll("_", " ") }));
const paymentStatuses = ["awaiting_payment", "processing", "paid", "failed", "cancelled", "refunded"]
  .map((value) => ({ value, label: value.replaceAll("_", " ") }));
const bankStatuses = ["Not checked", "Arrive", "Afterpay", "Stripe", "Wise", "waitting..", "Checked1", "Checked2", "Checked3", "Checked4", "Checked5", "Checked6", "Other"]
  .map((value) => ({ value, label: value }));

const baseFields: readonly FilterDefinition[] = [
  { value: "submittedAt", label: "Submitted time", kind: "date" },
  { value: "updatedAt", label: "Updated date", kind: "date" },
  { value: "reference", label: "Ref No.", kind: "text" },
  { value: "productTitle", label: "Product", kind: "text" },
  { value: "size", label: "Size", kind: "text" },
  { value: "paymentProof", label: "Payment proof", kind: "boolean", options: yesNo, paymentProof: true },
  { value: "amountPayable", label: "Amount payable", kind: "number", finance: true },
  { value: "amountPaid", label: "Amount paid", kind: "number", finance: true },
  { value: "amountOwing", label: "Amount owing", kind: "number", finance: true },
  { value: "bankRecon", label: "Bank reconciliation", kind: "select", options: bankStatuses, finance: true },
  { value: "remark", label: "Remark", kind: "text" },
  { value: "designText", label: "Design text", kind: "text" },
  { value: "urgent", label: "Urgency", kind: "boolean", options: [{ value: "true", label: "Urgent" }, { value: "false", label: "Normal" }] },
  { value: "neededDate", label: "Delivery date", kind: "date" },
  { value: "deliveryMethod", label: "Delivery method", kind: "select", options: deliveryMethods },
  { value: "deliveryAddress", label: "Delivery address", kind: "text", contact: true },
  { value: "customerSource", label: "Customer source", kind: "select", options: customerSources },
  { value: "customerName", label: "Customer name", kind: "text" },
  { value: "customerPhone", label: "Phone", kind: "text", contact: true },
  { value: "customerEmail", label: "Email", kind: "text", contact: true },
  { value: "assignedUserId", label: "Assigned artist", kind: "user" },
  { value: "submittedByUserId", label: "Submitted by", kind: "user" },
  { value: "status", label: "Order status", kind: "select", options: orderStatuses },
  { value: "paymentStatus", label: "Payment status", kind: "select", options: paymentStatuses },
  { value: "fileSent", label: "File sent", kind: "boolean", options: yesNo },
  { value: "downloaded", label: "Downloaded", kind: "boolean", options: yesNo },
  { value: "printed", label: "Printed", kind: "boolean", options: yesNo },
  { value: "completed", label: "Completed", kind: "boolean", options: yesNo },
  { value: "customerNotified", label: "Customer notified", kind: "boolean", options: yesNo },
  { value: "delivered", label: "Delivered", kind: "boolean", options: yesNo },
  { value: "artistFee", label: "Artist fee", kind: "number", finance: true },
  { value: "materialCost", label: "Material cost", kind: "number", finance: true },
];

const operatorLabels: Readonly<Record<FormFilterOperator, string>> = {
  equals: "is", notEquals: "is not", isAnyOf: "is any of", isNoneOf: "is none of",
  before: "before", after: "after", between: "between",
  contains: "contains", greaterThan: "greater than", lessThan: "less than",
  isEmpty: "is empty", isNotEmpty: "is not empty",
};

function operatorsFor(field: FilterDefinition): readonly FormFilterOperator[] {
  if (field.kind === "date") return ["equals", "before", "after", "between", "isEmpty", "isNotEmpty"];
  if (field.kind === "number") return ["equals", "greaterThan", "lessThan", "between", "isEmpty", "isNotEmpty"];
  if (field.kind === "text") return ["contains", "equals", "notEquals", "isEmpty", "isNotEmpty"];
  if (field.kind === "user") return ["equals", "notEquals", "isAnyOf", "isNoneOf", "isEmpty", "isNotEmpty"];
  if (field.kind === "select") return ["equals", "notEquals", "isAnyOf", "isNoneOf", "isEmpty", "isNotEmpty"];
  return ["equals"];
}

function customDefinition(field: FormsFilterCustomField): FilterDefinition {
  const kind: FilterKind = field.fieldType === "date" ? "date"
    : field.fieldType === "number" ? "number"
      : field.fieldType === "select" || field.fieldType === "radio" ? "select" : "text";
  return {
    value: `custom:${field.id}`,
    label: field.label,
    kind,
    options: kind === "select" ? field.options.map((value) => ({ value, label: value })) : undefined,
    finance: field.section === "finance",
    contact: field.section === "customer",
  };
}

function newCondition(): DraftFilterCondition {
  return { field: "", operator: "contains", value: "" };
}

function normalizedForField(field: FilterDefinition, people: readonly FilterOption[]): FormFilterCondition {
  if (field.kind === "date") return { field: field.value, operator: "equals", value: aucklandDateInput() };
  const first = (field.kind === "user" ? people : field.options)?.[0]?.value ?? "";
  return { field: field.value, operator: field.kind === "text" ? "contains" : "equals", value: first };
}

function splitCommonConditions(conditions: readonly FormFilterCondition[]) {
  let submittedFrom = "";
  let submittedTo = "";
  let artist = "";
  const advanced: FormFilterCondition[] = [];

  for (const condition of conditions) {
    if (!submittedFrom && condition.field === "submittedAt" && condition.operator === "between" && Array.isArray(condition.value)) {
      submittedFrom = condition.value[0] ?? "";
      submittedTo = condition.value[1] ?? "";
    } else if (!artist && condition.field === "assignedUserId" && condition.operator === "equals" && typeof condition.value === "string") {
      artist = condition.value;
    } else {
      advanced.push(condition);
    }
  }

  return {
    submittedFrom,
    submittedTo,
    artist,
    advanced: advanced.length ? advanced : [newCondition()],
  };
}

function compileFilterGroup(
  match: "and" | "or",
  submittedFrom: string,
  submittedTo: string,
  artist: string,
  draft: readonly DraftFilterCondition[],
): FormFilterGroup | null {
  if (filterDraftError(submittedFrom, submittedTo, artist, draft)) return null;
  const conditions: FormFilterCondition[] = [];
  if (submittedFrom && submittedTo) {
    conditions.push({ field: "submittedAt", operator: "between", value: [submittedFrom, submittedTo] });
  }
  if (artist) conditions.push({ field: "assignedUserId", operator: "equals", value: artist });
  for (const condition of draft) {
    if (!condition.field) continue;
    if (condition.operator !== "isEmpty" && condition.operator !== "isNotEmpty") {
      const complete = typeof condition.value === "string" ? Boolean(condition.value) : condition.value.every(Boolean);
      if (!complete) continue;
    }
    conditions.push({ ...condition, field: condition.field });
  }
  return { match, conditions };
}

function filterDraftError(
  submittedFrom: string,
  submittedTo: string,
  artist: string,
  draft: readonly DraftFilterCondition[],
) {
  if ((submittedFrom && !submittedTo) || (!submittedFrom && submittedTo) || (submittedFrom && submittedTo && submittedFrom > submittedTo)) {
    return "Choose both dates in chronological order.";
  }
  if (draft.some((condition) => condition.field && (condition.operator === "isAnyOf" || condition.operator === "isNoneOf") && (!Array.isArray(condition.value) || condition.value.length === 0))) {
    return "Choose at least one value for each multi-value condition.";
  }
  const total = (submittedFrom && submittedTo ? 1 : 0) + (artist ? 1 : 0) + draft.filter((condition) => condition.field).length;
  return total > MAX_FILTER_CONDITIONS ? `Use no more than ${MAX_FILTER_CONDITIONS} total conditions.` : null;
}

export function FormsFilterBuilder({
  conditions,
  match,
  canViewFinance,
  canViewCustomerContact = false,
  canViewPaymentProof = false,
  people = [],
  customFields = [],
  preset = "all",
  onPresetChange,
  renderSavedSearches,
  onApply,
}: Readonly<{
  conditions: readonly FormFilterCondition[];
  match: "and" | "or";
  canViewFinance: boolean;
  canViewCustomerContact?: boolean;
  canViewPaymentProof?: boolean;
  people?: readonly Readonly<{ id: string; name: string }>[];
  customFields?: readonly FormsFilterCustomField[];
  preset?: "all" | "lastSixMonths" | "lastYear";
  onPresetChange?: (preset: "all" | "lastSixMonths" | "lastYear") => void;
  renderSavedSearches?: (group: FormFilterGroup | null, close: () => void, load: (queryString: string) => void) => ReactNode;
  onApply: (group: FormFilterGroup) => void;
}>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const initial = splitCommonConditions(conditions);
  const [draftMatch, setDraftMatch] = useState<"and" | "or">(match);
  const [draftSubmittedFrom, setDraftSubmittedFrom] = useState(initial.submittedFrom);
  const [draftSubmittedTo, setDraftSubmittedTo] = useState(initial.submittedTo);
  const [draftArtist, setDraftArtist] = useState(initial.artist);
  const [draft, setDraft] = useState<readonly DraftFilterCondition[]>(initial.advanced);
  const peopleOptions = people.map((person) => ({ value: person.id, label: person.name }));
  const availableFields = [...baseFields, ...customFields.map(customDefinition)].filter((field) =>
    (canViewFinance || !field.finance) &&
    (canViewCustomerContact || !field.contact) &&
    (canViewPaymentProof || !field.paymentProof)
  );

  function show() {
    const next = splitCommonConditions(conditions);
    setDraftMatch("and");
    setDraftSubmittedFrom(next.submittedFrom);
    setDraftSubmittedTo(next.submittedTo);
    setDraftArtist(next.artist);
    setDraft(next.advanced);
    setOpen(true);
  }

  function close() {
    setOpen(false);
  }

  useContainedDialog({
    active: open,
    dialogRef,
    initialFocusRef: closeButtonRef,
    additionalActiveRef: backdropRef,
    returnFocusRef: triggerRef,
    onClose: close,
  });

  useEffect(() => {
    if (!open) return;

    function closeFromOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && dialogRef.current?.contains(event.target)) return;
      setOpen(false);
    }

    document.addEventListener("click", closeFromOutsideClick);
    return () => document.removeEventListener("click", closeFromOutsideClick);
  }, [open]);

  function update(index: number, next: DraftFilterCondition) {
    setDraft((current) => current.map((condition, position) => position === index ? next : condition));
  }

  function apply() {
    const group = compileFilterGroup(draftMatch, draftSubmittedFrom, draftSubmittedTo, draftArtist, draft);
    if (!group) return;
    close();
    onApply(group);
  }

  function resetDraft() {
    setDraftMatch("and");
    setDraftSubmittedFrom("");
    setDraftSubmittedTo("");
    setDraftArtist("");
    setDraft([newCondition()]);
    onPresetChange?.("all");
  }

  function loadSavedSearch(queryString: string) {
    const source = new URLSearchParams(queryString);
    const parsed = parseFormWorkbenchQuery({
      match: source.get("match") ?? undefined,
      filter: source.getAll("filter"),
    });
    const next = splitCommonConditions(parsed.conditions);
    setDraftMatch(parsed.match);
    setDraftSubmittedFrom(next.submittedFrom);
    setDraftSubmittedTo(next.submittedTo);
    setDraftArtist(next.artist);
    setDraft(next.advanced);
  }

  const draftError = filterDraftError(draftSubmittedFrom, draftSubmittedTo, draftArtist, draft);
  const compiledDraft = compileFilterGroup(draftMatch, draftSubmittedFrom, draftSubmittedTo, draftArtist, draft);
  const occupiedSlots = draft.length + (draftSubmittedFrom || draftSubmittedTo ? 1 : 0) + (draftArtist ? 1 : 0);

  return (
    <div className={styles.filterBuilder}>
      <button
        ref={triggerRef}
        className={styles.filterButton}
        type="button"
        aria-expanded={open}
        aria-label={conditions.length ? `Filter orders (${conditions.length} active)` : "Filter orders"}
        onClick={show}
      >
        <span className={styles.filterButtonText}>Filter{conditions.length ? ` · ${conditions.length}` : ""}</span>
        <LuFilter className={styles.filterButtonIcon} aria-hidden="true" />
        {conditions.length ? <span className={styles.filterButtonCount} aria-hidden="true">{conditions.length}</span> : null}
      </button>
      {open ? (
        <>
        <div
          ref={backdropRef}
          className={styles.filterBackdrop}
          data-testid="filter-backdrop"
          aria-hidden="true"
          onMouseDown={close}
        />
        <div
          ref={dialogRef}
          className={styles.filterPanel}
          role="dialog"
          aria-modal="true"
          aria-label="Order filters"
        >
          <div className={styles.filterHeading}>
            <strong>Filter orders</strong>
            <button ref={closeButtonRef} type="button" aria-label="Close filters" onClick={close}>×</button>
          </div>
          <label className={styles.filterMatch}>
            <span>Match</span>
            <select value={draftMatch} onChange={(event) => setDraftMatch(event.target.value === "or" ? "or" : "and")}>
              <option value="and">all conditions</option>
              <option value="or">any condition</option>
            </select>
          </label>
          <h3 className={styles.filterGroupTitle}>Common conditions</h3>
          <div className={styles.filterCommonRow}>
            <span>Submitted date</span>
            <input
              aria-label="Submitted date from"
              type="date"
              value={draftSubmittedFrom}
              onChange={(event) => setDraftSubmittedFrom(event.target.value)}
            />
            <span className={styles.filterRangeSeparator}>to</span>
            <input
              aria-label="Submitted date to"
              type="date"
              value={draftSubmittedTo}
              onChange={(event) => setDraftSubmittedTo(event.target.value)}
            />
            <select aria-label="Artist" value={draftArtist} onChange={(event) => setDraftArtist(event.target.value)}>
              <option value="">Artist</option>
              {peopleOptions.map((person) => <option key={person.value} value={person.value}>{person.label}</option>)}
              {draftArtist && !peopleOptions.some((person) => person.value === draftArtist)
                ? <option value={draftArtist}>Unavailable artist</option>
                : null}
            </select>
          </div>
          {draftError ? <p className={styles.filterValidation} role="alert">{draftError}</p> : null}
          <h3 className={styles.filterGroupTitle}>Field combinations</h3>
          <div className={styles.filterRows}>
            {draft.map((condition, index) => {
              const definition = condition.field ? availableFields.find((field) => field.value === condition.field) : undefined;
              const options = definition?.kind === "user" ? peopleOptions : definition?.options;
              const isBetween = condition.operator === "between";
              const isMultiChoice = condition.operator === "isAnyOf" || condition.operator === "isNoneOf";
              const isNoValue = condition.operator === "isEmpty" || condition.operator === "isNotEmpty";
              const values = typeof condition.value === "string" ? [condition.value] : condition.value;
              return (
                <div className={styles.filterRow} data-filter-row="true" key={`${index}-${condition.field}`}>
                  <select
                    aria-label={`Filter field ${index + 1}`}
                    value={condition.field}
                    onChange={(event) => {
                      const next = availableFields.find((field) => field.value === event.target.value);
                      update(index, next ? normalizedForField(next, peopleOptions) : newCondition());
                    }}
                  >
                    <option value="">Choose field</option>
                    {availableFields.map((field) => (
                      <option key={field.value} value={field.value}>{field.label}</option>
                    ))}
                  </select>
                  {definition ? <select
                    aria-label={`Filter operator ${index + 1}`}
                    value={condition.operator}
                    onChange={(event) => {
                      const operator = event.target.value as FormFilterOperator;
                      update(index, {
                        ...condition,
                        operator,
                        value: operator === "between"
                          ? [values[0] || aucklandDateInput(), values[1] || values[0] || aucklandDateInput()]
                          : operator === "isAnyOf" || operator === "isNoneOf"
                            ? values[0] ? [values[0]] : []
                            : values[0] ?? "",
                      });
                    }}
                  >
                    {operatorsFor(definition).map((operator) => <option key={operator} value={operator}>{operatorLabels[operator]}</option>)}
                  </select> : <select aria-label={`Filter operator ${index + 1}`} value="" disabled><option value="">Contains</option></select>}
                  {!definition ? <input aria-label={`Filter value ${index + 1}`} value="" placeholder="Value" disabled readOnly /> : isNoValue ? <span className={styles.filterNoValue}>No value needed</span> : options && isMultiChoice ? (
                    <fieldset className={styles.filterMultiValues} aria-label={`Filter values ${index + 1}`}>
                      <legend className={styles.visuallyHidden}>Choose filter values</legend>
                      {options.map((option) => {
                        const checked = values.includes(option.value);
                        return <label key={option.value}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => update(index, {
                              ...condition,
                              value: checked
                                ? values.filter((value) => value !== option.value)
                                : [...values, option.value],
                            })}
                          />
                          <span>{option.label}</span>
                        </label>;
                      })}
                    </fieldset>
                  ) : options ? (
                    <select
                      aria-label={`Filter value ${index + 1}`}
                      value={values[0] ?? ""}
                      onChange={(event) => update(index, { ...condition, value: event.target.value })}
                    >
                      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  ) : (
                    <span className={styles.filterValues}>
                      <input
                        aria-label={`Filter value ${index + 1}`}
                        type={definition.kind === "date" ? "date" : definition.kind === "number" ? "number" : "text"}
                        step={definition.kind === "number" ? "0.01" : undefined}
                        value={values[0] ?? ""}
                        onChange={(event) => update(index, { ...condition, value: isBetween ? [event.target.value, values[1] ?? ""] : event.target.value })}
                      />
                      {isBetween ? <input
                        aria-label={`Filter end value ${index + 1}`}
                        type={definition.kind === "date" ? "date" : "number"}
                        step={definition.kind === "number" ? "0.01" : undefined}
                        value={values[1] ?? ""}
                        onChange={(event) => update(index, { ...condition, value: [values[0] ?? "", event.target.value] })}
                      /> : null}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove condition ${index + 1}`}
                    onClick={() => setDraft((current) => current.filter((_, position) => position !== index))}
                  >×</button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className={styles.addFilterButton}
            disabled={occupiedSlots >= MAX_FILTER_CONDITIONS}
            onClick={() => setDraft((current) => [...current, newCondition()])}
          >+ Add condition</button>
          <section className={styles.savedSearchWorkspace} aria-labelledby="saved-searches-heading">
            <h3 id="saved-searches-heading" className={styles.filterGroupTitle}>Saved searches</h3>
            <div className={styles.filterPresetButtons}>
              {([
                ["all", "All data"],
                ["lastSixMonths", "Last 6 months"],
                ["lastYear", "Last year"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={preset === value}
                  onClick={() => {
                    close();
                    onPresetChange?.(value);
                  }}
                >{label}</button>
              ))}
            </div>
            {renderSavedSearches?.(compiledDraft, close, loadSavedSearch)}
          </section>
          <div className={styles.filterActions}>
            <button type="button" onClick={resetDraft}>Reset filters</button>
            <button type="button" aria-label="Apply filters" className={styles.filterApply} disabled={!compiledDraft} onClick={apply}>Search</button>
          </div>
        </div>
        </>
      ) : null}
    </div>
  );
}
