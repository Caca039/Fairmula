//Small helpers for text and numbers.
//All text goes on the page with textContent. So text from users or from the AI is never read as HTML.

export const money = (number) => `RM${number.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const shortMoney = (number) => money(number).replace(".00", "");                  //RM89.00 -> RM89
export const percent = (number) => `${number < 0 ? "−" : "+"}${Math.abs(number).toFixed(1)}%`;

//The backend uses file names. People understand the names of the documents better
const DOCUMENTS = {
  "npra_annex1_part8_cosmetic_claims.pdf": "NPRA Guideline for Cosmetic Claims",
  "npra_annex1_part10_cosmetic_advertisement.pdf": "NPRA Guideline for Cosmetic Advertisement",
  "npra_cosmetic_guidelines_2022.pdf": "NPRA Guidelines for Control of Cosmetic Products",
  "npra_faq_cosmetic_advertisements_2025.pdf": "NPRA FAQ on cosmetic advertisements",
  "asa_malaysian_code_of_advertising_practice.pdf": "ASA Malaysian Code of Advertising Practice",
};
export function withDocumentNames(text) {
  for (const [file, name] of Object.entries(DOCUMENTS)) text = text.replaceAll(file, name);
  return text;
}

//Makes one element with text inside
export function make(tag, text = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

//Copies a <template> from check.html
export const copy = (id) => document.getElementById(id).content.firstElementChild.cloneNode(true);

//**word** becomes a bold word. Every part is added as text
function addLine(element, line) {
  line.split(/\*\*(.+?)\*\*/).forEach((part, i) => element.append(i % 2 ? make("strong", part) : part));
  return element;
}

//The AI answers in Markdown. We only need paragraphs, lists and bold words
export function showAnswer(box, answer) {
  box.replaceChildren();
  let list = null;
  for (const line of withDocumentNames(answer).split("\n").map((one) => one.trim())) {
    const item = line.match(/^(?:[-*•]|(\d+)[.)])\s+(.*)/);
    if (!line) continue;
    if (!item) {
      list = null;
      box.append(addLine(make("p"), line.replace(/^#+\s*/, "")));
      continue;
    }
    const kind = item[1] ? "OL" : "UL";
    if (list?.tagName !== kind) {
      list = make(kind);
      box.append(list);
    }
    list.append(addLine(make("li"), item[2]));
  }
}
