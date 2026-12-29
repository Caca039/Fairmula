//Puts the result on the page: first the price from /predict, later the claims from /history.
import { getBrief } from "./api.js";
import { copy, make, money, percent, shortMoney, withDocumentNames } from "./text.js";
import { slidePearl } from "./tube.js";

const find = (id) => document.getElementById(id);
const write = (id, text) => { find(id).textContent = text; };

export const VERDICTS = { "Allowed": "verdict-yes", "Needs proof": "verdict-proof", "Not allowed": "verdict-no", "Unclear": "verdict-unclear" };
//The backend sends "-" if there is no safer wording. Then we say what to do
const WITHOUT_SAFER_WORDING = {
  "Allowed": "Not needed. You can keep this wording.",
  "Needs proof": "Collect evidence before you use it.",
  "Not allowed": "No safer wording was found. Remove this claim.",
  "Unclear": "Ask NPRA before you use it.",
};
const PRICE_ADVICE = {
  above: "Lower the price, or give customers a clear reason to pay more.",
  inside: "Compare it with real prices in Malaysia before you launch.",
  below: "Check that the price still covers your costs.",
};
const STEPS = {
  predict_price: "Asked the price model for a price range and the main reasons.",
  price_gap: "Compared your planned price with the range.",
  search_regulations: "Searched the Malaysian rules for your claims.",
  generate_brief: "Made the PDF brief and saved the check.",
  lookup_history: "Looked at your earlier checks.",
};


/*---------- Price ----------*/

//The tube is the price range. A planned price far outside would make the tube very small, so then the pearl stops earlier
function drawTube(low, high, planned) {
  const tube = find("tube");
  const width = high - low;
  const place = Math.min(Math.max(planned || low, low - width * 0.6), high + width * 0.6);
  const numbers = {
    "--low": low, "--high": high, "--price": place,
    "--from": Math.min(low, place) - width * 0.11, "--to": Math.max(high, place) + width * 0.11,
  };
  for (const [name, value] of Object.entries(numbers)) tube.style.setProperty(name, value);
  tube.querySelector(".tube-low").textContent = money(low);
  tube.querySelector(".tube-high").textContent = money(high);
  tube.querySelector(".tube-price b").textContent = money(planned || 0);
  tube.querySelector(".tube-price").hidden = tube.querySelector(".tube-carrier").hidden = !planned;
  if (planned) slidePearl(tube.querySelector(".tube-carrier"));
  return place !== planned && Boolean(planned);        //true = the pearl is not at its real place
}

//Where the planned price is, and how far it is from the predicted price in percent.
//The same rule as compare_price in the backend, so the page and the PDF say the same
export function comparePrice(planned, price) {
  if (!planned) return { position: null, gap: null };
  const [low, high] = price.range_myr;
  const position = planned < low ? "below" : planned > high ? "above" : "inside";
  return { position, gap: (planned - price.predicted_price_myr) / price.predicted_price_myr * 100 };
}

function showRange(planned, price) {
  const [low, high] = price.range_myr;
  const { position, gap } = comparePrice(planned, price);
  find("range").replaceChildren(money(low), " ", make("span", "to"), " ", money(high));
  write("range-usd", `USD ${price.range_usd[0].toFixed(2)} to ${price.range_usd[1].toFixed(2)}`);
  const { known_ingredients: known, total_ingredients: total } = price;
  write("known", `The model recognised ${known} of ${total} ${total === 1 ? "ingredient" : "ingredients"}.`);
  const isFarAway = drawTube(low, high, planned);

  const badge = find("position");
  badge.hidden = !planned;
  badge.className = `position is-${position}`;
  let words = `You gave no planned price. The predicted price is ${money(price.predicted_price_myr)}.`;
  if (planned) {
    badge.textContent = `${position[0].toUpperCase()}${position.slice(1)} the range`;
    words = `${shortMoney(planned)} is ${position} the range, ${Math.abs(gap).toFixed(1)}% ${gap < 0 ? "below" : "above"} `
      + `the predicted price of ${money(price.predicted_price_myr)}.`;
  }
  write("price-words", words);
  find("tube").setAttribute("aria-label", `Price scale. The range goes from ${money(low)} to ${money(high)}. ${planned ? words : ""}`);
  write("price-help", [
    PRICE_ADVICE[position],
    `The typical error of the model is ${price.typical_error_percent}%, so this is a range and not one exact price.`,
    isFarAway ? "The pearl is far outside the range, so its place in the drawing is not exact." : "",
  ].filter(Boolean).join(" "));
}

//Bars to the left = lower price, bars to the right = higher price. The longest bar fills its side
function showReasons(price) {
  write("typical", money(price.typical_product_myr));
  const longest = Math.max(...price.top_reasons.map((reason) => Math.abs(reason.effect_percent)), 1);
  find("reasons").replaceChildren(...price.top_reasons.map(({ factor, effect_percent: effect }) => {
    const row = copy("reason-row");
    row.querySelector(".reason-name").textContent = factor;
    row.querySelector(".reason-value").textContent = percent(effect);
    const chart = row.querySelector(".reason-chart");
    chart.classList.add(effect < 0 ? "is-lower" : "is-higher");
    chart.style.setProperty("--size", Math.abs(effect) / longest);
    return row;
  }));
}

//product = the form, price = the answer of /predict
export function showPrice(product, price) {
  write("result-title", product.product_name);
  write("fact-size", `${product.size_ml} ml`);
  write("fact-type", product.product_type === "Treatments" ? "Treatments (serums)" : product.product_type);
  write("fact-tier", product.brand_tier);
  showRange(product.planned_price_rm, price);
  showReasons(price);
}


/*---------- Claims ----------*/

//claims = the checked claims from /history, given = how many claims the visitor wrote
export function showClaims(claims, given) {
  const amount = (number) => `${number} ${number === 1 ? "claim" : "claims"}`;
  if (claims.length < given) {           //the AI can forget one, so we say it
    write("claims-message", `You wrote ${amount(given)}, but the AI agent checked ${claims.length}. Ask about the missing one in the chat below.`);
  } else {
    write("claims-message", claims.length ? `Done. Fairmula checked ${amount(claims.length)}.` : "You wrote no claims, so Fairmula only checked the price.");
  }
  find("claims-result").hidden = claims.length === 0;
  find("claim-rows").replaceChildren(...claims.map((item) => {
    const row = copy("claim-row");
    const [claim, verdict, rule, safer] = row.children;
    claim.textContent = item.claim;
    verdict.firstElementChild.textContent = item.verdict;
    verdict.firstElementChild.classList.add(VERDICTS[item.verdict] ?? "verdict-unclear");
    rule.textContent = withDocumentNames(item.rule);
    const hasWording = !["", "-"].includes(item.safer_wording.trim());
    safer.append(hasWording ? make("strong", item.safer_wording) : WITHOUT_SAFER_WORDING[item.verdict] ?? "");
    return row;
  }));
}


/*---------- PDF and steps ----------*/

//Gets the PDF and saves it like a normal download. "message" is the place for the result in words
export async function downloadBrief(fileName, button, message) {
  button.disabled = true;
  message.textContent = "Getting the PDF…";
  try {
    const link = make("a");
    link.href = URL.createObjectURL(await getBrief(fileName));
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    message.textContent = "The PDF is in your downloads.";
  } catch (error) {
    message.textContent = error.type === "missing"
      ? "This PDF was not found. Check the product again to make a new one."
      : "The PDF can’t be downloaded now. Check your connection and that the Fairmula server is running. Then try again.";
  }
  button.disabled = false;
}

//The agent sends the names of its tools. It can use the same tool more than once. We show every tool one time
export function showSteps(tools) {
  find("steps").replaceChildren(...[...new Set(tools)].map((tool) => {
    const times = tools.filter((one) => one === tool).length;
    return make("li", (STEPS[tool] ?? `Used the tool “${tool}”.`) + (times > 1 ? ` It did this ${times} times.` : ""));
  }));
  find("how-checked").hidden = tools.length === 0;
  find("how-checked").open = false;
}

export function showPdf(briefFile) {
  find("save").hidden = false;
  write("download-message", "");
  write("pdf-note", "");
  find("download").onclick = () => downloadBrief(briefFile, find("download"), find("download-message"));
}

//The AI agent writes the values into the PDF. If it changed something, the PDF has another price than this page. Then we say it
export function comparePdf(product, price, check) {
  const [low, high] = check.price.range_myr;
  const isSame = low === price.range_myr[0] && high === price.range_myr[1] && check.planned_price_rm === product.planned_price_rm;
  write("pdf-note", isSame ? "" : `The PDF shows other numbers: a range of ${money(low)} to ${money(high)} and `
    + `${check.planned_price_rm ? `a planned price of ${shortMoney(check.planned_price_rm)}` : "no planned price"}. `
    + "The AI agent didn’t copy your form exactly. The price on this page uses what you typed.");
}
