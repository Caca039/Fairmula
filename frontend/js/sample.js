//Example data. The page uses it for two things only:
//1. the button "Fill with an example", 2. the test links (?state=loading, ?state=error, ?state=result).
//A real check never uses the prices, rules and verdicts in this file. They come from the backend.

//The form, exactly as somebody would type it
export const EXAMPLE = {
  product_name: "Clear Glow Niacinamide Serum",
  product_type: "Treatments",
  size_ml: "30",
  ingredients: "Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Dimethyl Isosorbide, Tamarindus Indica Seed Gum, "
    + "Xanthan Gum, Isoceteth-20, Ethoxydiglycol, Phenoxyethanol, Chlorphenesin",
  brand_tier: "Budget",
  planned_price_rm: "89",
  claims: ["Treats acne", "Reduces dark spots"],
};

//The same shape as /predict
export const EXAMPLE_PRICE = {
  predicted_price_usd: 15.77,
  range_usd: [12.01, 20.7],
  predicted_price_myr: 65.92,
  range_myr: [50.22, 86.52],
  typical_error_percent: 31.3,
  brand_tier: "Budget",
  typical_product_myr: 208.05,
  top_reasons: [
    { factor: "Brand positioning (Budget)", effect_percent: -64.6 },
    { factor: "Number of ingredients (11)", effect_percent: -12.1 },
    { factor: "Product type (Treatments)", effect_percent: 2.7 },
  ],
  known_ingredients: 5,
  total_ingredients: 11,
};

//The same shape as "claims" in /history
export const EXAMPLE_CLAIMS = [
  {
    claim: "Treats acne", verdict: "Not allowed",
    rule: '"Heals, treats or stops acne" is not allowed (npra_annex1_part8_cosmetic_claims.pdf, page 5)',
    safer_wording: "Helps to reduce acne",
  },
  {
    claim: "Reduces dark spots", verdict: "Allowed",
    rule: '"Prevent/reduce dark spot" is allowed (npra_annex1_part8_cosmetic_claims.pdf, page 5)',
    safer_wording: "-",
  },
];
export const EXAMPLE_TOOLS = ["predict_price", "price_gap", "search_regulations", "search_regulations", "generate_brief"];
