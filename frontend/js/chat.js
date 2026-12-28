//The small chat under the result. The AI gets the check and the earlier messages, so it knows what the question is about.
import { ask } from "./api.js";
import { downloadBrief } from "./result.js";
import { make, showAnswer } from "./text.js";

const SHORTEST = 3, LONGEST = 5000;      //the backend accepts so many characters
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

function setWaiting(waiting) {
  button.disabled = waiting;
  for (const one of examples.children) one.disabled = waiting;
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

async function send(question) {
  if (question.length < SHORTEST) return showError("Write a question first.");
  if (question.length > LONGEST) return showError(`Your question is too long. Use ${LONGEST} characters at most.`);
  showError("");
  setWaiting(true);
  const thisChat = number;
  const mine = addMessage("You", "from-user");
  mine.append(make("p", question));
  const reply = addMessage("Fairmula", "from-fairmula");
  reply.append(make("p", "Looking for the answer. This can take a minute."));
  try {
    //The backend reads the last 10 messages. The first two are the check itself, so they must always be there
    const history = [...talk.slice(0, 2), ...talk.slice(2).slice(-8)];
    const { answer, brief_file } = await ask(question, history);
    if (thisChat !== number) return;
    showAnswer(reply, answer);
    if (brief_file) addPdfButton(reply, brief_file);
    talk.push({ role: "user", content: question }, { role: "assistant", content: answer });
    if (input.value.trim() === question) input.value = "";
  } catch (problem) {
    if (thisChat !== number) return;
    //Take the two messages away, but keep the question in the box
    mine.parentElement.remove();
    reply.parentElement.remove();
    input.value ||= question;
    showError(PROBLEMS[problem.type] ?? "Something went wrong on the server. Send your question again in a few minutes.");
  }
  setWaiting(false);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!button.disabled) send(input.value.trim());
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
    example.addEventListener("click", () => send(question));
    return example;
  }));
}
