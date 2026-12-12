// Match the visible label across the amount, currency and optional tax suffix.
export function priceText(expected: string) {
  return (_: string, node: Element | null) =>
    node?.textContent === expected
    && !Array.from(node.children).some((child) => child.textContent === expected);
}
