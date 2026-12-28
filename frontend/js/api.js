//All calls to the backend are in this file. The other files never use the address themselves.
import { sampleReply } from "./sample.js";

//true = the page shows saved example data and never calls the backend.
//To connect the page: start the backend and change this to false
export const USES_SAMPLE_DATA = true;

//Where the backend is running
const API_ADDRESS = "http://127.0.0.1:8000";

const LONGEST_WAIT = 5 * 60 * 1000;     //milliseconds. A check takes 1 to 3 minutes, so after 5 something is wrong

//One kind of error for the whole page. check.js has a message for every type:
//"input" = the backend didn't accept the answers, "busy" = the AI service, "offline" = no connection,
//"database" = MongoDB is off, "missing" = the PDF is gone, "broken" = something else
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

//Sends one request and returns the reply. "send" is the data for the backend. Without it, we only ask for something
async function call(path, send) {
  if (USES_SAMPLE_DATA) return sampleReply(path, send);
  let reply;
  try {
    reply = await fetch(API_ADDRESS + path, {
      method: send ? "POST" : "GET",
      headers: send ? { "Content-Type": "application/json" } : {},
      body: send ? JSON.stringify(send) : undefined,
      signal: AbortSignal.timeout(LONGEST_WAIT),
    });
  } catch (error) {
    throw new ApiError(error.name === "TimeoutError" ? "busy" : "offline");
  }
  if (reply.ok) return reply;
  const { detail } = await reply.json().catch(() => ({}));
  if (reply.status === 400 || reply.status === 422) throw new ApiError("input", readDetails(detail));
  if (reply.status === 404) throw new ApiError("missing");
  if (reply.status === 503) throw new ApiError(path.startsWith("/history") ? "database" : "busy");
  throw new ApiError("broken");
}


/*---------- One function for each endpoint ----------*/

//history = the earlier messages: [{ role: "user" or "assistant", content }]. Gives { answer, tools_used, brief_file }
export async function ask(text, history = []) {
  return (await call("/ask", { text, history })).json();
}

export async function getHistory(productName = "") {
  return (await call(`/history?product_name=${encodeURIComponent(productName)}`)).json();
}

//Gives the PDF as a file
export async function getBrief(fileName) {
  return (await call(`/briefs/${encodeURIComponent(fileName)}`)).blob();
}


/*---------- One full check ----------*/

//The agent reads normal text, so the form becomes one text that asks for a PDF brief
export function writeQuestion(product) {
  const claims = product.claims.map((claim, i) => `${i + 1}. ${claim}`);
  return [
    "Please check this product and create a PDF brief.",
    `Product name: ${product.product_name}`,
    `Product type: ${product.product_type}`,
    `Size: ${product.size_ml} ml`,
    `Brand positioning: ${product.brand_tier}`,
    `Ingredients: ${product.ingredients}`,
    `Planned price: ${product.planned_price_rm ? `RM${product.planned_price_rm}` : "not given"}`,
    claims.length ? `Marketing claims:\n${claims.join("\n")}` : "Marketing claims: none",
  ].join("\n");
}

//Two steps: 1. the agent checks the product and makes the PDF. 2. We get the saved check with the same PDF name.
//The numbers and verdicts come from the saved check, not from the text of the AI
export async function checkProduct(product) {
  const question = writeQuestion(product);
  const { answer, tools_used, brief_file } = await ask(question);
  const talk = [{ role: "user", content: question }, { role: "assistant", content: answer }];
  if (!brief_file) return { check: null, answer, tools_used, brief_file, talk };

  let check;
  try {
    check = (await getHistory()).find((item) => item.brief_file === brief_file);
  } catch (error) {
    if (error.type !== "database") throw error;
  }
  if (!check) {                         //the PDF is ready, but the check was not saved
    const error = new ApiError("database");
    error.brief_file = brief_file;
    throw error;
  }
  return { check, answer, tools_used, brief_file, talk };
}
