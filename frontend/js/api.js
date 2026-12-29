//All calls to the backend are in this file. The other files never use the address themselves.

//Where the backend is running
const API_ADDRESS = "http://127.0.0.1:8000";

const LONGEST_WAIT = 5 * 60 * 1000;     //milliseconds. A check takes 1 to 3 minutes, so after 5 something is wrong

//One kind of error for all pages. check.js and history.js have a message for every type:
//"input" = the backend didn't accept the answers, "busy" = the AI service, "offline" = no connection,
//"database" = MongoDB is off, "unsaved" = the check is not in the database, "missing" = the PDF is gone, "broken" = something else
export class ApiError extends Error {
  constructor(type, details = "") {
    super(details || type);
    this.type = type;
    this.details = details;
  }
}

//FastAPI sends one sentence, or a list with one item for every wrong field
function readDetails(detail) {
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) return "";
  return detail.map((item) => `${item.loc?.at(-1) ?? "input"}: ${item.msg}`).join(". ");
}

//After a crash in the backend, the browser also says "no connection". So we ask if the backend is still running
const isRunning = () => fetch(`${API_ADDRESS}/health`).then((reply) => reply.ok, () => false);

//Sends one request and returns the reply. "send" is the data for the backend. Without it, we only ask for something
async function call(path, send) {
  let reply;
  try {
    reply = await fetch(API_ADDRESS + path, {
      method: send ? "POST" : "GET",
      headers: send ? { "Content-Type": "application/json" } : {},
      body: send ? JSON.stringify(send) : undefined,
      signal: AbortSignal.timeout(LONGEST_WAIT),
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw new ApiError("busy");
    throw new ApiError(await isRunning() ? "broken" : "offline");
  }
  if (reply.ok) return reply;
  const { detail } = await reply.json().catch(() => ({}));
  if (reply.status === 400 || reply.status === 422) throw new ApiError("input", readDetails(detail));
  if (reply.status === 404) throw new ApiError("missing");
  if (reply.status === 503) throw new ApiError(path.startsWith("/history") ? "database" : "busy");
  throw new ApiError("broken");
}


/*---------- One function for each endpoint ----------*/

//The price model. No AI, so it answers in a few seconds
export async function predictPrice({ ingredients, size_ml, product_type, brand_tier }) {
  return (await call("/predict", { ingredients, size_ml, product_type, brand_tier })).json();
}

//The AI agent. history = the earlier messages: [{ role: "user" or "assistant", content }].
//Gives { answer, tools_used, brief_file }
export async function ask(text, history = []) {
  return (await call("/ask", { text, history })).json();
}

//The saved checks, newest first. The backend sends 20 at most. An empty name gives all products
export async function getChecks(productName = "") {
  return (await call(`/history?product_name=${encodeURIComponent(productName)}`)).json();
}

//The saved check that belongs to one PDF brief. The verdicts come from here, never from the text of the AI
export async function findCheck(briefFile) {
  const checks = await getChecks();
  const check = checks.find((item) => item.brief_file === briefFile);
  if (!check) throw new ApiError("unsaved");
  return check;
}

//The numbers about the price model
export async function getModelInfo() {
  return (await call("/model-info")).json();
}

//Gives the PDF as a file
export async function getBrief(fileName) {
  return (await call(`/briefs/${encodeURIComponent(fileName)}`)).blob();
}


/*---------- The form as one text ----------*/

//The agent reads normal text. This text asks it to check every claim and to create a PDF brief
export function writeQuestion(product) {
  const claims = product.claims.map((claim, i) => `${i + 1}. ${claim}`);
  return [
    "Please check this product and every marketing claim in the list. Then create a PDF brief. Use the values exactly as I wrote them.",
    `Product name: ${product.product_name}`,
    `Size: ${product.size_ml} ml`,
    `Product type: ${product.product_type}`,
    `Brand positioning: ${product.brand_tier}`,
    `Planned price: ${product.planned_price_rm ? `RM${product.planned_price_rm}` : "not given"}`,
    `Ingredients: ${product.ingredients}`,
    claims.length ? `Marketing claims:\n${claims.join("\n")}` : "Marketing claims: none",
  ].join("\n");
}

//Also gives "talk": the first two messages of the chat, so the agent later knows which product we mean
export async function askForBrief(product) {
  const question = writeQuestion(product);
  const reply = await ask(question);
  return { ...reply, talk: [{ role: "user", content: question }, { role: "assistant", content: reply.answer }] };
}
