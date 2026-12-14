// Door-to-door freight has no flat rate. Never infer free delivery from EXW.
export const shippingPolicy = Object.freeze({
  incoterm: 'EXW',
  faq: 'sunglasses-factory-shipping-incoterms',
});
