import re
from pathlib import Path
from pypdf import PdfReader
from rag import document_store


def simplify(text):
    #Keep only letters and numbers, so spaces and line breaks don't matter
    return re.sub(r"[^a-z0-9]", "", text.lower())


#Read the real text of every page in every PDF
real_pages = {}
for path in sorted(Path("../docs").glob("*.pdf")):
    real_pages[path.name] = [simplify(page.extract_text()) for page in PdfReader(path).pages]

checked = 0
wrong = []
for doc in document_store.filter_documents():
    if "ALLOWED claim:" in doc.content:
        continue
    source = doc.meta["source"]
    start = simplify(doc.content)[:50]
    found = [number for number, text in enumerate(real_pages[source], start=1) if start in text]
    if found:
        checked += 1
        if doc.meta["page_number"] not in found:
            wrong.append((source, doc.meta["page_number"], found))

print("Chunks checked:", checked)
print("Chunks with a wrong page number:", len(wrong))
for source, saved, found in wrong[:15]:
    print(source, "| saved page", saved, "| real page", found)

#Where is the substantiation rule really?
name = "asa_malaysian_code_of_advertising_practice.pdf"
phrase = simplify("ready for scrutiny without delay")
for number, text in enumerate(real_pages.get(name, []), start=1):
    if phrase in text:
        print("\nSubstantiation rule is on PDF page", number)
for doc in document_store.filter_documents():
    if doc.meta["source"] == name and phrase in simplify(doc.content):
        print("Saved as page", doc.meta["page_number"], "| chunk starts with:", doc.content[:100])