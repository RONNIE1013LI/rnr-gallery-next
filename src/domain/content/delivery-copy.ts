export const deliveryCopy = Object.freeze({
  production: "Standard production time is 3 business days from the date the order is placed.",
  newZealand: "New Zealand: 2–3 business days after production.",
  australiaDhl: "DHL Express to a major city on Australia’s east coast usually takes around 2 days after production.",
  australiaStandard: "Standard delivery to Australia usually takes around one week after dispatch, excluding remote areas.",
  australiaRemote: "Delivery to remote areas may take longer for both services.",
});

export const australiaDeliverySummary = [
  deliveryCopy.australiaDhl,
  deliveryCopy.australiaStandard,
  deliveryCopy.australiaRemote,
].join(" ");
