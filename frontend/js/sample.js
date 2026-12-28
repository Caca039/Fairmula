//Example data for api.js, in exactly the same shape as the real backend sends it.
//The numbers, rules and verdicts come from a real check of this test serum. Only the answers of the chat are written by hand.
//When the page is connected to the backend, this file is not used any more.

const WAIT = 5000;        //milliseconds. A real check takes 1 to 3 minutes

const CHECK = {
  _id: "sample",
  product_name: "Clear Glow Niacinamide Serum",
  ingredients: "Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Dimethyl Isosorbide, Tamarindus Indica Seed Gum, "
    + "Xanthan Gum, Isoceteth-20, Ethoxydiglycol, Phenoxyethanol, Chlorphenesin",
  size_ml: 30,
  product_type: "Treatments",
  brand_tier: "Budget",
  planned_price_rm: 89,
  price: {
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
    note: "Market benchmark from US specialty-retail prices (Sephora, 2023), converted to RM. Not a Malaysian market price.",
  },
  price_position: "above",
  gap_percent: 35.0,
  claims: [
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
  ],
  brief_file: "20261228_233126_clear_glow_niacinamide_serum.pdf",
  created_at: "2026-12-28T15:31:26Z",
};

const FIRST_ANSWER = {
  answer: "Your planned price of **RM89.00** is above the predicted range of RM50.22 to RM86.52.\n\n"
    + "- **Treats acne**: Not allowed\n- **Reduces dark spots**: Allowed\n\nThe PDF brief is ready.",
  tools_used: ["predict_price", "price_gap", "search_regulations", "search_regulations", "generate_brief"],
  brief_file: CHECK.brief_file,
};

//The chat has an answer for the three example questions only
const CHAT = [
  ["above the range", "Your planned price of **RM89.00** is RM2.48 above the highest price of the range (RM86.52).\n\n"
    + "- The main reason for the low range is the **Budget** positioning. It lowers the prediction by 64.6% compared with a typical product.\n"
    + "- You can lower the price, or give customers a clear reason to pay more.\n\n"
    + "The range comes from US prices. Compare it with real prices in Malaysia."],
  ["instead of", "You can say **“Helps to reduce acne”**.\n\n"
    + "The rules for skin products allow “Prevent/control/reduce acne/breakout”. They don’t allow “Heals, treats or stops acne” "
    + "(npra_annex1_part8_cosmetic_claims.pdf, page 5)."],
  ["how sure", "The typical error of the price model is **31.3%**. That is why you see a range and not one exact price.\n\n"
    + "The real price can also be outside the range."],
];
const NO_ANSWER = "This is example data, so I can only answer the three questions above. "
  + "When this page is connected to the backend, the AI agent answers your own questions here.";

function chatAnswer(question) {
  const found = CHAT.find(([words]) => question.toLowerCase().includes(words));
  return { answer: found ? found[1] : NO_ANSWER, tools_used: [], brief_file: null };
}

const asReply = (data) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
const pause = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));

//Does the same as a request to the backend
export async function sampleReply(path, send) {
  if (path.startsWith("/history")) return asReply([CHECK]);
  if (path.startsWith("/briefs/")) return fetch(`sample/${CHECK.brief_file}`);
  if (send.history.length === 0) {
    await pause(WAIT);
    return asReply(FIRST_ANSWER);
  }
  await pause(1500);
  return asReply(chatAnswer(send.text));
}

//For the button "Fill with an example" and the test links
export const EXAMPLE = {
  product_name: CHECK.product_name,
  product_type: CHECK.product_type,
  size_ml: "30",
  ingredients: CHECK.ingredients,
  brand_tier: CHECK.brand_tier,
  planned_price_rm: "89",
  claims: CHECK.claims.map((item) => item.claim),
};
export const EXAMPLE_RESULT = {
  check: CHECK, ...FIRST_ANSWER,
  talk: [{ role: "user", content: "Please check this product." }, { role: "assistant", content: FIRST_ANSWER.answer }],
};
