//The "Check a product" page: reads the form, finds mistakes, asks api.js for the check, and shows
//the waiting message, an error message or the result.
import { checkProduct, writeQuestion } from "./api.js";
import { startChat } from "./chat.js";
import { downloadBrief, showResult } from "./result.js";
import { EXAMPLE, EXAMPLE_RESULT } from "./sample.js";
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
const testState = new URLSearchParams(window.location.search).get("state");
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


/*---------- Waiting, problems and result: only one of them is visible ----------*/

function showOnly(id) {
  for (const one of ["waiting", "problems", "result"]) find(one).hidden = one !== id;
}

//Goes to the new part of the page. Screen readers read the title
function goTo(title) {
  title.focus({ preventScroll: true });
  title.closest(".sheet").scrollIntoView({ block: "start" });
}

let clock = null;
function setWaiting(waiting) {
  sendButton.disabled = waiting;
  sendButton.textContent = waiting ? "Checking…" : "Check this product";
  clearInterval(clock);
  if (!waiting) return;
  const start = Date.now();
  const showTime = () => {
    const seconds = Math.floor((Date.now() - start) / 1000);
    find("waiting-time").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  showTime();
  clock = setInterval(showTime, 1000);
}

function showWaiting(hasClaims) {
  find("waiting-text").textContent = hasClaims ? "Checking your claims against Malaysian rules." : "Working out your price range.";
  setWaiting(true);
  showOnly("waiting");
  document.title = "Checking… | Fairmula";
  goTo(find("waiting-title"));
}

const again = { words: "Try again", run: () => form.requestSubmit() };
const toForm = { words: "Go to the form", run: () => { form.scrollIntoView(); find("product_name").focus({ preventScroll: true }); } };
const PROBLEMS = {
  input: {
    title: "Some information was not accepted",
    text: "Nothing is lost, your form is still there. Check the product type, the size and the ingredients. Then press “Check this product” again.",
    action: toForm,
  },
  busy: {
    title: "The AI service is busy",
    text: "It has too much work now, or today’s free quota is used up. Your form is still there. Wait a few minutes and try again. If it still doesn’t work, try again tomorrow.",
    action: again,
  },
  offline: {
    title: "No connection to Fairmula",
    text: "This page can’t reach the Fairmula server. Your form is still there. Check your internet connection and that the server is running. Then try again.",
    action: again,
  },
  database: {
    title: "Your PDF is ready, but the result can’t be shown here",
    text: "The database is off, so this page can’t load the price and the claims. The PDF brief has the full result. Download it now, and turn the database on before your next check.",
    action: { words: "Download PDF brief", run: ({ brief_file }, button, message) => downloadBrief(brief_file, button, message) },
  },
  unfinished: {
    title: "The check is not finished",
    text: "The AI agent made no PDF brief. Read its answer, change your form if you need to, and try again.",
    action: toForm,
  },
  broken: {
    title: "Something went wrong on the server",
    text: "Your form is still there. Wait a few minutes and try again.",
    action: again,
  },
};

//problem = an error from api.js: { type, details, brief_file }
function makeProblem(problem) {
  const { title, text, action } = PROBLEMS[problem.type] ?? PROBLEMS.broken;
  const box = copy("problem");
  const part = (name) => box.querySelector(name);
  part("h2").textContent = title;
  part(".problem-text").textContent = text;
  if (problem.answer) {
    part(".problem-answer").hidden = false;
    showAnswer(part(".problem-answer"), problem.answer);
  }
  if (problem.details) {
    part(".problem-details").hidden = false;
    part(".problem-details").textContent = `Message from the server: ${problem.details}`;
  }
  const button = part("button");
  button.textContent = action.words;
  button.addEventListener("click", () => action.run(problem, button, part(".problem-actions p")));
  return box;
}

function showProblems(problems) {
  find("problems").replaceChildren(...problems.map(makeProblem));
  showOnly("problems");
  document.title = "Check a product | Fairmula";
  goTo(find("problems").querySelector("h2"));
}

function showFinished(result) {
  if (!result.check) return showProblems([{ type: "unfinished", answer: result.answer }]);
  showOnly("result");
  showResult(result);
  startChat(result.talk, result.check);
  document.title = "Your result is ready | Fairmula";       //visitors in another tab can see it
  goTo(find("result-title"));
}


/*---------- Start ----------*/

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (sendButton.disabled) return;
  const values = readForm();
  const mistakes = findMistakes(values);
  showMistakes(mistakes);
  const first = FIELDS.find((name) => mistakes[name]);
  if (first) return (first === "brand_tier" ? form.elements.brand_tier[0] : find(first)).focus();

  const product = makeProduct(values);
  showWaiting(product.claims.length > 0);
  try {
    const result = await checkProduct(product);
    setWaiting(false);
    showFinished(result);
  } catch (error) {
    if (!error.type) console.error(error);      //a mistake in our own code
    setWaiting(false);
    showProblems([error]);
  }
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

sendButton.disabled = false;

//Test links: check.html?state=loading, ?state=error and ?state=result
if (testState === "loading") showWaiting(true);
if (testState === "error") {
  showProblems([
    { type: "input", details: "size_ml: Input should be less than or equal to 1000" }, { type: "busy" }, { type: "offline" },
    { type: "database", brief_file: EXAMPLE_RESULT.brief_file },
  ]);
}
if (testState === "result") showFinished(EXAMPLE_RESULT);
