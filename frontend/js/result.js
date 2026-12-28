//Puts one finished check on the page. The data has the same shape as one item from /history.
import { getBrief, USES_SAMPLE_DATA } from "./api.js";
import { copy, make, money, percent, shortMoney, withDocumentNames } from "./text.js";
import { slidePearl } from "./tube.js";

const find = (id) => document.getElementById(id);
const write = (id, text) => { find(id).textContent = text; };

const VERDICTS = { "Allowed": "verdict-yes", "Needs proof": "verdict-proof", "Not allowed": "verdict-no", "Unclear": "verdict-unclear" };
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

function showPrice({ price, planned_price_rm: planned, price_position: position, gap_percent: gap }) {
  const [low, high] = price.range_myr;
  find("range").replaceChildren(money(low), " ", make("span", "to"), " ", money(high));
  write("range-usd", `USD ${price.range_usd[0].toFixed(2)} to ${price.range_usd[1].toFixed(2)}`);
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


/*---------- Claims ----------*/

function showClaims(claims) {
  find("no-claims").hidden = claims.length > 0;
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

//The agent can use the same tool more than once. We show every tool one time
function showSteps(tools) {
  find("steps").replaceChildren(...[...new Set(tools)].map((tool) => {
    const times = tools.filter((one) => one === tool).length;
    return make("li", (STEPS[tool] ?? `Used the tool “${tool}”.`) + (times > 1 ? ` It did this ${times} times.` : ""));
  }));
}

export function showResult({ check, tools_used, brief_file }) {
  find("sample-note").hidden = !USES_SAMPLE_DATA;
  write("result-title", check.product_name);
  write("fact-size", `${check.size_ml} ml`);
  write("fact-type", check.product_type === "Treatments" ? "Treatments (serums)" : check.product_type);
  write("fact-tier", check.brand_tier);
  showPrice(check);
  showReasons(check.price);
  showClaims(check.claims);
  showSteps(tools_used);
  write("download-message", "");
  find("download").onclick = () => downloadBrief(brief_file, find("download"), find("download-message"));
  find("result").querySelector("details").open = false;
}
