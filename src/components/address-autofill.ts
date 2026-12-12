import type { AddressInput } from "@/domain/address/types";

// NZ profiles can store the suburb on the second postal line and the city
// separately. AU profiles use that line for the unit and the city for suburb.
export const addressAutofill = {
  NZ: { building: "off", suburb: "address-line2", region: "address-level2" },
  AU: { building: "address-line2", suburb: "address-level2", region: "address-level1" },
} as const;

export function isBrowserAutofill(input: HTMLInputElement) {
  return input.matches(":is(:autofill, :-webkit-autofill)");
}

export function suburbFields(
  address: Pick<AddressInput, "country" | "building">,
  input: HTMLInputElement,
) {
  const suburb = input.value;
  // A profile may instead have a unit on line two. Never submit that as a suburb.
  if (address.country === "NZ"
    && /^(?:#?\d+[a-z]?|(?:unit|flat|apt\.?|apartment|suite|level|floor|building|room)\s+\S+)$/i.test(suburb.trim())
    && isBrowserAutofill(input)) {
    return { building: address.building || suburb, suburb: "" };
  }
  return { suburb };
}

// Keep one-click profile fill for an empty form. Once an address has been
// started, a contact suggestion must not complete it from another profile.
export function contactSection(
  address: Pick<AddressInput, "building" | "street" | "suburb" | "region" | "postcode">,
  id: string,
) {
  return address.building || address.street || address.suburb || address.region || address.postcode
    ? `section-contact${id.replace(/[^a-z0-9]/gi, "")} `
    : "";
}
