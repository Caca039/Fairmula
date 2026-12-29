//The History page: the saved checks from /history, and the numbers about the price model from /model-info.
//This page never uses the AI.
import { getChecks, getModelInfo } from "./api.js";
import { downloadBrief, VERDICTS } from "./result.js";
import { copy, make, money, shortMoney } from "./text.js";

const MOST_CHECKS = 20;       //the backend sends 20 checks at most
const PROBLEMS = {
  database: {
    title: "The database is off",
    text: "Your saved checks are in the database, so they can’t be loaded now. Turn the database on. Then try again.",
  },
  offline: {
    title: "No connection to Fairmula",
    text: "This page can’t reach the Fairmula server. Check that the server is running. Then try again.",
  },
  broken: {
    title: "Something went wrong on the server",
    text: "This is not your mistake. Wait a few minutes and try again.",
  },
};

const find = (id) => document.getElementById(id);
const list = find("list"), status = find("list-status"), nameBox = find("search-name");


/*---------- One saved check ----------*/

//The database keeps the time in UTC. We always show Malaysia time, also on a computer in another country
const MALAYSIA = "Asia/Kuala_Lumpur";
const day = new Intl.DateTimeFormat("en-GB", { timeZone: MALAYSIA, day: "numeric", month: "long", year: "numeric" });
const hour = new Intl.DateTimeFormat("en-GB", { timeZone: MALAYSIA, hour: "numeric", minute: "2-digit", hourCycle: "h12" });

function makeClaim({ claim, verdict }) {
  const row = copy("saved-claim");
  const badge = row.querySelector(".verdict");
  row.querySelector(".saved-claim").textContent = claim;
  badge.textContent = verdict;
  badge.classList.add(VERDICTS[verdict] ?? "verdict-unclear");
  return row;
}

function makeCheck(check) {
  const row = copy("saved-check");
  const part = (name) => row.querySelector(name);
  const date = new Date(check.created_at);
  const [low, high] = check.price.range_myr;
  part("time").dateTime = check.created_at;
  part("time").textContent = day.format(date);
  part(".saved-date span").textContent = hour.format(date);
  part("h3").textContent = check.product_name;
  part(".saved-range").textContent = `${money(low)} to ${money(high)}`;
  //planned_price_rm is 0 if the seller gave no price
  part(".saved-price").textContent = check.planned_price_rm
    ? `${shortMoney(check.planned_price_rm)}${check.price_position ? `, ${check.price_position} the range` : ""}` : "Not given";
  part(".saved-claims").replaceChildren(...check.claims.length ? check.claims.map(makeClaim) : [make("li", "No claims in this check.")]);

  //The name in the label helps screen readers, because every check has the same button
  const button = part(".saved-pdf button");
  button.setAttribute("aria-label", `Download PDF brief: ${check.product_name}, ${day.format(date)}`);
  button.addEventListener("click", () => downloadBrief(check.brief_file, button, part(".saved-pdf p")));
  part(".saved-pdf").hidden = !check.brief_file;
  return row;
}


/*---------- The list ----------*/

//Only one of these stands under the search box. "" hides all of them
function showOnly(id) {
  for (const one of ["loading", "empty", "no-match", "problem"]) find(one).hidden = one !== id;
}

function countChecks(amount, name) {
  if (amount === MOST_CHECKS) return `The ${amount} newest checks${name ? ` with “${name}” in the name` : ". Search by name to find older ones"}. Times are in Malaysia time.`;
  const checks = amount === 1 ? "1 check" : `${amount} checks`;
  return `${checks}${name ? ` with “${name}” in the name` : ""}, newest first. Times are in Malaysia time.`;
}

function showChecks(checks, name) {
  list.replaceChildren(...checks.map(makeCheck));
  showOnly(checks.length ? "" : name ? "no-match" : "empty");
  status.textContent = checks.length ? countChecks(checks.length, name) : name ? `No saved check has “${name}” in the product name.` : "";
  find("show-all").hidden = !name;
  find("search").hidden = !checks.length && !name;        //nothing is saved, so there is nothing to search
}

function showProblem(problem) {
  if (!problem.type) console.error(problem);              //a mistake in our own code
  const { title, text } = PROBLEMS[problem.type] ?? PROBLEMS.broken;
  list.replaceChildren();
  status.textContent = "";
  find("problem").querySelector("h3").textContent = title;
  find("problem").querySelector("p").textContent = text;
  showOnly("problem");
}

//The buttons are off while we wait. So an old answer can never come after a new one
function setBusy(busy) {
  for (const id of ["search-send", "show-all"]) find(id).disabled = busy;
}

async function loadChecks(name = "") {
  setBusy(true);
  //During a search, the old list stays until the new one is there. So the page doesn't jump
  showOnly(list.children.length ? "" : "loading");
  status.textContent = name ? "Searching…" : "Loading your saved checks…";
  try {
    showChecks(await getChecks(name), name);
  } catch (problem) {
    showProblem(problem);
  }
  setBusy(false);
}

find("search").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!find("search-send").disabled) loadChecks(nameBox.value.trim());
});

//After these two buttons, the button is gone. So the keyboard goes to the title of the list
find("show-all").addEventListener("click", async () => {
  nameBox.value = "";
  await loadChecks();
  find("list-title").focus();
});
find("problem").querySelector("button").addEventListener("click", async () => {
  if (find("model").hidden) loadModel();
  await loadChecks(nameBox.value.trim());
  find("list-title").focus();
});


/*---------- About the price model ----------*/

async function loadModel() {
  find("model-status").textContent = "Loading the numbers…";
  try {
    const info = await getModelInfo();
    find("model-name").textContent = info.model_name;
    find("model-r2").textContent = info.test_r2;
    find("model-r2-percent").textContent = `${Math.round(info.test_r2 * 100)}%`;
    find("model-error").textContent = `${info.typical_error_percent}%`;
    find("model-features").textContent = info.number_of_features;
    find("model-status").textContent = "";
    find("model").hidden = false;
  } catch {
    find("model-status").textContent = "These numbers can’t be loaded now. Check that the Fairmula server is running. Then reload this page.";
  }
}


/*---------- Start ----------*/

//Test links: history.html?state=loading, ?state=empty and ?state=error. They show these states without real data
const testState = new URLSearchParams(window.location.search).get("state");
loadModel();
if (["loading", "empty", "error"].includes(testState)) {
  find("test-note").hidden = false;
  if (testState === "loading") {
    setBusy(true);
    showOnly("loading");
    status.textContent = "Loading your saved checks…";
  }
  if (testState === "empty") showChecks([], "");
  if (testState === "error") showProblem({ type: "database" });
} else {
  loadChecks();
}
