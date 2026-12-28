//The "Check a product" page: reads the form, finds mistakes, and starts one check.
//A check has two parts. They start together: /predict gives the price at once, /ask checks the claims in 1 to 3 minutes.
import { askForBrief, findCheck, predictPrice, writeQuestion } from "./api.js";
import { showExamples, startChat } from "./chat.js";
import { comparePdf, comparePrice, showClaims, showPdf, showPrice, showSteps } from "./result.js";
import { EXAMPLE, EXAMPLE_CLAIMS, EXAMPLE_PRICE, EXAMPLE_TOOLS } from "./sample.js";
import { copy, showAnswer } from "./text.js";

const MOST_CLAIMS = 5;
const LONGEST_TEXT = 5000;            //the backend accepts so many characters for the whole product
const DRAFT = "fairmula-form";        //the browser keeps the form under this name until the tab is closed

const find = (id) => document.getElementById(id);
const form = find("form");
const sendButton = find("send");
const claimList = find("claims");


/*---------- Read and fill the form ----------*/

//Exactly what the visitor typed
function readForm() {
  const data = new FormData(form);
  const text = (name) => data.get(name) ?? "";
  return {
    product_name: text("product_name"), product_type: text("product_type"), size_ml: text("size_ml"),
    ingredients: text("ingredients"), brand_tier: text("brand_tier"), planned_price_rm: text("planned_price_rm"),
    claims: data.getAll("claim"),
  };
}

function fillForm(values) {
  for (const name of ["product_name", "product_type", "size_ml", "ingredients", "planned_price_rm"]) find(name).value = values[name];
  for (const radio of form.elements.brand_tier) radio.checked = radio.value === values.brand_tier;
  claimList.replaceChildren();
  for (const claim of values.claims.length ? values.claims : [""]) addClaim(claim);
  countIngredients();
  showMistakes({});
}

//"89", "RM89" and "RM 89.00" are the same price. "1,000 ml" and "1000" are the same size.
//NaN means "this is not a number"
function readNumber(text) {
  const plain = text.replace(/^\s*rm|ml\s*$/gi, "").replace(/,(?=\d{3}(\D|$))/g, "").trim();
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
}

//The model finds the ingredients by a comma and a space. So "Water,Glycerin" needs a space, but "1,2-Hexanediol" is one name.
//A list with one ingredient on each line and no commas also works
function cleanIngredients(text) {
  const list = text.includes(",") ? text : text.trim().replace(/\s*\n\s*/g, ", ");
  return list.replace(/\s+/g, " ").replace(/,(?=[^\s\d])|(?<=[^\s\d]),(?=\d)/g, ", ").replace(/^[\s,]+|[\s,]+$/g, "");
}

//The same answers, ready for the backend
function makeProduct(values) {
  return {
    product_name: values.product_name.trim(),
    product_type: values.product_type,
    size_ml: readNumber(values.size_ml),
    ingredients: cleanIngredients(values.ingredients),
    brand_tier: values.brand_tier,
    planned_price_rm: values.planned_price_rm.trim() ? readNumber(values.planned_price_rm) : 0,
    claims: values.claims.map((claim) => claim.trim().replaceAll("|", "/")).filter(Boolean),    //the agent uses | itself
  };
}

function countIngredients() {
  const text = cleanIngredients(find("ingredients").value);
  const amount = text ? text.split(/, (?![^()]*\))/).length : 0;      //a comma between ( and ) doesn't count
  find("ingredients-count").textContent = amount ? `Fairmula finds ${amount} ${amount === 1 ? "ingredient" : "ingredients"}.` : "";
}


/*---------- Mistakes ----------*/

function checkSize(text) {
  const size = readNumber(text);
  if (!text.trim()) return "Write the size in ml.";
  if (Number.isNaN(size)) return "Use only a number, for example 30.";
  if (size <= 0) return "The size must be more than 0 ml.";
  return size > 1000 ? "The size can be 1000 ml at most." : "";
}

function checkPrice(text) {
  if (!text.trim()) return "";
  const price = readNumber(text);
  if (Number.isNaN(price)) return "Use only a number, for example 89.";
  return price <= 0 ? "The price must be more than RM0. You can also leave this empty." : "";
}

function checkIngredients(text, values) {
  if (cleanIngredients(text).length < 3) return "Paste the ingredient list of your product.";
  const length = writeQuestion(makeProduct(values)).length;
  return length > LONGEST_TEXT
    ? `Your answers are too long together: ${length} characters. The most is ${LONGEST_TEXT}. Make the ingredient list or the claims shorter.` : "";
}

//Gives one sentence for every wrong field, for example { size_ml: "Write the size in ml." }
function findMistakes(values) {
  const all = {
    product_name: values.product_name.trim() ? "" : "Write the name of your product.",
    product_type: values.product_type ? "" : "Choose a product type.",
    size_ml: checkSize(values.size_ml),
    ingredients: checkIngredients(values.ingredients, values),
    brand_tier: values.brand_tier ? "" : "Choose one of the five cards.",
    planned_price_rm: checkPrice(values.planned_price_rm),
  };
  return Object.fromEntries(Object.entries(all).filter(([, text]) => text));
}

const FIELDS = ["product_name", "product_type", "size_ml", "ingredients", "brand_tier", "planned_price_rm"];

function showMistake(name, text) {
  const message = find(`${name}-error`);
  message.textContent = text;
  message.hidden = !text;
  if (text) find(name).setAttribute("aria-invalid", "true");
  else find(name).removeAttribute("aria-invalid");
}

function showMistakes(mistakes) {
  for (const name of FIELDS) showMistake(name, mistakes[name] ?? "");
  const amount = Object.keys(mistakes).length;
  find("form-message").textContent = amount === 0 ? "A full check takes 1 to 3 minutes."
    : `Please look at ${amount === 1 ? "1 field" : `${amount} fields`} above. Your text is still there.`;
  find("form-message").classList.toggle("is-wrong", amount > 0);
}


/*---------- Claims: 1 to 5 boxes ----------*/

function updateClaims() {
  const boxes = [...claimList.children];
  boxes.forEach((box, i) => {
    const input = box.querySelector("input"), remove = box.querySelector("button");
    input.id = `claim-${i + 1}`;
    box.querySelector("label").htmlFor = input.id;
    box.querySelector("label").textContent = `Claim ${i + 1}`;
    remove.setAttribute("aria-label", `Remove claim ${i + 1}`);
    remove.hidden = boxes.length === 1;
  });
  find("add-claim").hidden = boxes.length >= MOST_CLAIMS;
}

function addClaim(text = "") {
  if (claimList.children.length >= MOST_CLAIMS) return null;
  const box = copy("claim-box");
  const input = box.querySelector("input");
  input.value = text;
  box.querySelector("button").addEventListener("click", () => {
    const next = box.nextElementSibling ?? box.previousElementSibling;
    box.remove();
    updateClaims();
    saveDraft();
    next.querySelector("input").focus();        //so people with a keyboard don't lose their place
  });
  claimList.append(box);
  updateClaims();
  return input;
}


/*---------- Never lose typed text ----------*/

//The browser remembers the form, so a reload doesn't delete it. Test links don't change the saved form
const testState = ["loading", "error", "result"].find((name) => name === new URLSearchParams(window.location.search).get("state"));
function saveDraft() {
  if (testState) return;
  try { sessionStorage.setItem(DRAFT, JSON.stringify(readForm())); } catch { /*some browsers don't allow it*/ }
}
function readDraft() {
  try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; }
}

//The example takes the place of the typed text. So we keep that text and can put it back
let textBefore = null;
find("use-example").addEventListener("click", () => {
  const values = readForm();
  const hasText = Object.values(values).flat().some((text) => text.trim());
  const isExample = JSON.stringify(values) === JSON.stringify(EXAMPLE);
  if (hasText && !isExample) textBefore = values;
  fillForm(EXAMPLE);
  saveDraft();
  find("undo-example").hidden = !textBefore;
});
find("undo-example").addEventListener("click", () => {
  fillForm(textBefore);
  saveDraft();
  textBefore = null;
  find("undo-example").hidden = true;
  find("use-example").focus();
});


/*---------- Waiting ----------*/

//The button is off while the backend works. So one click never starts two checks
function setBusy(busy) {
  sendButton.disabled = busy;
  sendButton.textContent = busy ? "Checking…" : "Check this product";
  find("form-message").textContent = busy ? "Working out your price. This takes a few seconds." : "A full check takes 1 to 3 minutes.";
}

const setTitle = (text) => { document.title = `${text} | Fairmula`; };      //visitors in another tab can see it
const setProgress = (text) => { find("progress").textContent = text; };     //the link at the top of the result

const DONE = "The full result is ready. See your claims and the PDF";

//Goes to the new part of the page. Screen readers read the title
function goTo(title) {
  title.focus({ preventScroll: true });
  title.closest(".sheet").scrollIntoView({ block: "start" });
}

let clock = null;
function showClaimsWaiting(hasClaims) {
  find("waiting-text").textContent = hasClaims ? "Checking your claims against Malaysian rules." : "Making your PDF brief.";
  const start = Date.now();
  const showTime = () => {
    const seconds = Math.floor((Date.now() - start) / 1000);
    find("waiting-time").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  showTime();
  clearInterval(clock);
  clock = setInterval(showTime, 1000);
  find("waiting").hidden = false;
  setProgress("The AI agent is still working. See the progress");
}

//Hides everything that comes from the AI agent, so an old answer never stands next to a new price
function clearClaims() {
  clearInterval(clock);
  for (const id of ["waiting", "claims-result", "save", "how-checked", "chat"]) find(id).hidden = true;
  find("claims-message").textContent = "";
  find("claims-problem").replaceChildren();
}


/*---------- Messages when something goes wrong ----------*/

const TO_FORM = "Go to the form", AGAIN = "Try again";
const PROBLEMS = {
  input: {
    title: "Some information was not accepted",
    why: "The server can’t use one of your answers.",
    next: "Check the product type, the size and the ingredients. Then press “Check this product” again.",
    button: TO_FORM,
  },
  busy: {
    title: "The AI service is busy",
    why: "It has too much work now, or today’s free quota is used up.",
    next: "Wait a few minutes and try again. If it still doesn’t work, try again tomorrow.",
    button: AGAIN,
  },
  offline: {
    title: "No connection to Fairmula",
    why: "This page can’t reach the Fairmula server.",
    next: "Check that the server is running. Then try again.",
    button: AGAIN,
  },
  database: {
    title: "The database is off",
    why: "The check is finished, but the claims can’t be loaded.",
    next: "Turn the database on and load the claims again. The PDF brief also has all verdicts.",
    button: "Load the claims again",
  },
  unsaved: {
    title: "The verdicts are only in the PDF",
    why: "The PDF brief is ready, but the check is not in the database. Maybe the database was off.",
    next: "Download the PDF brief below. It has all verdicts.",
  },
  unfinished: {
    title: "The AI agent made no PDF brief",
    why: "So there is no claims table. You can read its answer here.",
    next: "Reply in the chat below, or try again.",
    button: AGAIN,
  },
  broken: {
    title: "Something went wrong on the server",
    why: "This is not your mistake.",
    next: "Wait a few minutes and try again.",
    button: AGAIN,
  },
};

//problem = an error from api.js: { type, details }. kept = what the visitor still has. run = what the button does
function makeProblem(problem, kept, run) {
  const { title, why, next, button: words } = PROBLEMS[problem.type] ?? PROBLEMS.broken;
  const box = copy("problem");
  const part = (name) => box.querySelector(name);
  part("h3").textContent = title;
  part(".problem-text").textContent = [why, kept, next].join(" ");
  if (problem.answer) {
    part(".problem-answer").hidden = false;
    showAnswer(part(".problem-answer"), problem.answer);
  }
  if (problem.details) {
    part(".problem-details").hidden = false;
    part(".problem-details").textContent = `Message from the server: ${problem.details}`;
  }
  part("button").hidden = !words;
  part("button").textContent = words ?? "";
  part("button").addEventListener("click", words === TO_FORM ? goToForm : run);
  return box;
}

function goToForm() {
  const wrong = FIELDS.find((name) => !find(`${name}-error`).hidden);
  if (wrong) return find(wrong).focus();
  form.scrollIntoView();
  find("product_name").focus({ preventScroll: true });
}

//No price: the message stands alone under the form
function showPriceProblems(problems) {
  find("problems").replaceChildren(...problems.map((problem) => {
    const box = makeProblem(problem, "Your form is still there.", () => form.requestSubmit());
    box.classList.add("sheet");
    return box;
  }));
  find("problems").hidden = false;
}

//No claims: the message stands in the place of the table, and the price stays
function showClaimsProblem(problem, run) {
  if (!problem.type) console.error(problem);        //a mistake in our own code
  find("claims-problem").replaceChildren(makeProblem(problem, "Your price above is still correct.", run));
  setTitle("The claims are not ready");
  setProgress("The claims are not ready. See why");
}


/*---------- One check ----------*/

async function startCheck(product) {
  setBusy(true);
  setTitle("Checking…");
  find("problems").hidden = find("result").hidden = true;
  const agent = askForBrief(product);       //starts now, and checkClaims waits for it
  agent.catch(() => {});                    //checkClaims shows its problems
  let price;
  try {
    price = await predictPrice(product);
    showPrice(product, price);
  } catch (error) {
    if (!error.type) console.error(error);
    setBusy(false);
    setTitle("Check a product");
    showPriceProblems([error]);
    //For example "None of these ingredients were recognised". It also stands next to the field
    if (error.type === "input" && /ingredients/i.test(error.details)) showMistake("ingredients", error.details);
    return goTo(find("problems").querySelector("h3"));
  }
  find("result").hidden = false;
  const claims = checkClaims(product, price, agent);
  goTo(find("result-title"));
  await claims;
}

//agent = the running question to /ask. "Try again" starts only this part again, because the price is already there
async function checkClaims(product, price, agent) {
  clearClaims();
  showClaimsWaiting(product.claims.length > 0);
  find("form-message").textContent = "Your price is ready. The claims take 1 to 3 minutes.";
  const { position } = comparePrice(product.planned_price_rm, price);
  try {
    const reply = await agent;
    clearClaims();
    showSteps(reply.tools_used);
    startChat(reply.talk);
    showExamples(position, []);
    find("chat").hidden = false;
    if (reply.brief_file) await loadClaims(product, price, reply.brief_file);
    else showClaimsProblem({ type: "unfinished", answer: reply.answer }, askAgain);
  } catch (error) {
    clearClaims();
    showClaimsProblem(error, askAgain);
  }
  setBusy(false);

  function askAgain() {
    setBusy(true);
    setTitle("Checking…");
    checkClaims(product, price, askForBrief(product));
    goToClaims();
  }
}

//The verdicts come from the saved check with the same PDF name. This needs no AI
async function loadClaims(product, price, briefFile) {
  showPdf(briefFile);
  try {
    const check = await findCheck(briefFile);
    find("claims-problem").replaceChildren();
    showClaims(check.claims, product.claims.length);
    setProgress(DONE);
    comparePdf(product, price, check);
    showExamples(comparePrice(product.planned_price_rm, price).position, check.claims);
    setTitle("Your result is ready");
  } catch (error) {
    showClaimsProblem(error, async () => {
      await loadClaims(product, price, briefFile);
      goToClaims();
    });
  }
}

//After "Try again" the button is gone, so the keyboard needs a new place
const goToClaims = () => find("claims-title").focus({ preventScroll: true });


/*---------- Start ----------*/

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (sendButton.disabled) return;
  const values = readForm();
  const mistakes = findMistakes(values);
  showMistakes(mistakes);
  const first = FIELDS.find((name) => mistakes[name]);
  if (first) (first === "brand_tier" ? form.elements.brand_tier[0] : find(first)).focus();
  else startCheck(makeProduct(values));
});

//A full check takes minutes, so the Enter key in a text box must not start it. In a claim box it adds the next box
form.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || !event.target.matches("input")) return;
  event.preventDefault();
  if (event.target.name === "claim" && event.target.value.trim()) (addClaim() ?? find("send")).focus();
});

//While somebody corrects a field, its message disappears as soon as the answer is right
form.addEventListener("input", (event) => {
  const { name } = event.target;
  if (name === "ingredients") countIngredients();
  if (FIELDS.includes(name) && !find(`${name}-error`).hidden) showMistake(name, findMistakes(readForm())[name] ?? "");
  saveDraft();
});
//When somebody leaves a field with a wrong answer, we say it at once. Empty fields can wait
form.addEventListener("change", ({ target }) => {
  if (FIELDS.includes(target.name) && target.value.trim()) showMistake(target.name, findMistakes(readForm())[target.name] ?? "");
});

find("add-claim").addEventListener("click", () => {
  addClaim()?.focus();
  saveDraft();
});

fillForm({ product_name: "", product_type: "", size_ml: "", ingredients: "", planned_price_rm: "", brand_tier: "", claims: [], ...(testState ? EXAMPLE : readDraft()) });

sendButton.disabled = Boolean(testState);

//Test links: check.html?state=loading, ?state=error and ?state=result.
//They show saved example data. All buttons that call the backend are off, so a test link never uses the free quota
if (testState) {
  const product = makeProduct(EXAMPLE);
  find("test-note").hidden = false;
  if (testState === "error") {
    const details = "size_ml: Input should be less than or equal to 1000";
    showPriceProblems([{ type: "input", details }, { type: "busy" }, { type: "offline" }, { type: "database" }]);
  } else {
    find("result").hidden = false;
    showPrice(product, EXAMPLE_PRICE);
    clearClaims();
    if (testState === "loading") showClaimsWaiting(true);
    else {
      showClaims(EXAMPLE_CLAIMS, 2);
      setProgress(DONE);
      showSteps(EXAMPLE_TOOLS);
      showPdf("");
      showExamples("above", EXAMPLE_CLAIMS);
      find("chat").hidden = false;
    }
  }
  for (const one of document.querySelectorAll("#problems button, #result button, #chat-text")) one.disabled = true;
  goTo(find("test-note"));
}
