//The small chat under the result. The AI gets the check and the earlier messages, so it knows what the question is about.
import { ask } from "./api.js";
import { downloadBrief } from "./result.js";
import { copy, make, showAnswer } from "./text.js";

const SHORTEST = 3, LONGEST = 5000;      //the backend accepts so many characters
const SLOW = 20000;                      //after 20 seconds we say that it is still working
const PROBLEMS = {
  busy: "The AI service is busy, or today’s free quota is used up. Wait a few minutes and send your question again.",
  offline: "No connection to Fairmula. Check that the server is running. Then send your question again.",
  input: "This question was not accepted. Change it a little and send it again.",
};

const form = document.getElementById("chat-form");
const input = document.getElementById("chat-text");
const button = document.getElementById("chat-send");
const error = document.getElementById("chat-error");
const messages = document.getElementById("messages");
const examples = document.getElementById("examples");

let talk = [];           //all messages: [{ role, content }]
let waiting = false;     //true while the AI looks for an answer
let number = 0;          //every new result starts a new chat. Old answers that come too late are not shown

function showError(text) {
  error.textContent = text;
  error.hidden = !text;
  input.setAttribute("aria-invalid", Boolean(text));
}

function addMessage(who, className) {
  const item = make("li", "", className);
  const body = make("div");
  item.append(make("b", who), body);
  messages.append(item);
  return body;
}

//Send is off while the chat waits, and when the question is too short
function updateSend() {
  button.disabled = waiting || input.value.trim().length < SHORTEST;
}

function setWaiting(value) {
  waiting = value;
  for (const one of examples.children) one.disabled = waiting;
  updateSend();
}

//The small serum drop with a text. The text changes when the answer takes long
function showWaiting(reply) {
  const box = copy("chat-waiting");
  reply.append(box);
  return setTimeout(() => { box.querySelector("p").textContent = "Still working. The AI service can be slow."; }, SLOW);
}

//In the chat, visitors can also ask for a new PDF brief
function addPdfButton(reply, briefFile) {
  const download = make("button", "Download this PDF brief", "button button-quiet");
  const message = make("p", "", "help");
  download.type = "button";
  message.setAttribute("role", "status");
  download.addEventListener("click", () => downloadBrief(briefFile, download, message));
  reply.append(download, message);
}

//isTyped = the question comes from the box, and not from an example button
async function send(question, isTyped) {
  if (question.length > LONGEST) return showError(`Your question is too long. Use ${LONGEST} characters at most.`);
  showError("");
  if (isTyped) input.value = "";
  setWaiting(true);
  const thisChat = number;
  const mine = addMessage("You", "from-user");
  mine.append(make("p", question));
  const reply = addMessage("Fairmula", "from-fairmula");
  const slowTimer = showWaiting(reply);
  try {
    //The backend reads the last 10 messages. The first two are the check itself, so they must always be there
    const history = [...talk.slice(0, 2), ...talk.slice(2).slice(-8)];
    const { answer, brief_file } = await ask(question, history);
    if (thisChat !== number) return;
    showAnswer(reply, answer);
    if (brief_file) addPdfButton(reply, brief_file);
    talk.push({ role: "user", content: question }, { role: "assistant", content: answer });
  } catch (problem) {
    if (thisChat !== number) return;
    //Take the two messages away and put the question back in the box. Text that was typed in the meantime also stays
    mine.parentElement.remove();
    reply.parentElement.remove();
    const newText = input.value.trim();
    if (!newText) input.value = question;
    else if (isTyped) input.value = `${question}\n${newText}`;
    showError(PROBLEMS[problem.type] ?? "Something went wrong on the server. Send your question again in a few minutes.");
  } finally {
    clearTimeout(slowTimer);
  }
  setWaiting(false);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!button.disabled) send(input.value.trim(), true);
});
input.addEventListener("input", updateSend);

//Enter sends, Shift + Enter makes a new line. isComposing: Enter only chooses a word, for example in Chinese
input.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  form.requestSubmit();
});

//talk = the first question and answer, from the check itself
export function startChat(firstMessages) {
  number += 1;
  talk = [...firstMessages];
  messages.replaceChildren();
  input.value = "";
  showError("");
  setWaiting(false);
}

//Up to three example questions that fit this result
export function showExamples(position, claims) {
  const wrong = claims.find((item) => item.verdict === "Not allowed");
  const questions = [
    position && `Why is my price ${position} the range?`,
    wrong && `What can I say instead of “${wrong.claim}”?`,
    "How sure is this price range?",
  ].filter(Boolean);
  examples.replaceChildren(...questions.map((question) => {
    const example = make("button", question, "example-question");
    example.type = "button";
    example.addEventListener("click", () => send(question, false));
    return example;
  }));
}
