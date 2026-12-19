import logging
from pathlib import Path
from transformers.utils import logging as hf_logging
from haystack.components.converters import PyPDFToDocument

#Hide progress bars and warnings so the output is easier to read
hf_logging.disable_progress_bar()
logging.getLogger("haystack").setLevel(logging.ERROR)

MODEL = "sentence-transformers/all-MiniLM-L6-v2"

#Step 1: load every PDF in the docs folder as a Haystack Document
file_paths = sorted(Path("../docs").glob("*.pdf"))
converter = PyPDFToDocument()
documents = converter.run(sources=file_paths)["documents"]

print("Number of documents:", len(documents))
for doc in documents:
    print(Path(doc.meta["file_path"]).name, "|", len(doc.content.split()), "words")

from collections import Counter
from haystack.components.preprocessors import DocumentCleaner, DocumentSplitter

#Step 2a: clean the text (remove empty lines, extra spaces, page headers/footers, repeated substrings, and ASA running footers)
cleaner = DocumentCleaner(
    remove_empty_lines=True,
    remove_extra_whitespaces=True,
    remove_repeated_substrings=True,
    remove_regex=r"–\s*Page\s*\d+|Page\s*\d+\s*of\s*\d+|Malaysian Code of Advertising Practice\s+\d+(?:\s+[A-Z][A-Z&]+)+",
)
cleaned = cleaner.run(documents=documents)["documents"]

#Step 2b: split into chunks of 150 words, with 30 words repeated between chunks
splitter = DocumentSplitter(split_by="word", split_length=150, split_overlap=30)
chunks = splitter.run(documents=cleaned)["documents"]
#Remove table-of-contents chunks
chunks = [chunk for chunk in chunks if "....." not in chunk.content]
#Replace any run of spaces or new lines with a single space
for chunk in chunks:
    chunk.content = " ".join(chunk.content.split())
print("\nNumber of chunks:", len(chunks))

#How many chunks come from each document
counts = Counter(Path(chunk.meta["file_path"]).name for chunk in chunks)
for name, count in counts.items():
    print(name, "|", count, "chunks")

#Look at one example chunk and its page number
example = chunks[5]
print("\nExample chunk from", Path(example.meta["file_path"]).name, "page", example.meta.get("page_number"))
print(example.content[:500])

import re
#Check: how many chunks still contain page labels or the ASA running footer
left_page = sum("– Page" in chunk.content for chunk in chunks)
left_footer = sum(bool(re.search(r"Malaysian Code of Advertising Practice\s+\d+\s+[A-Z]{2,}", chunk.content)) for chunk in chunks)
print("\nChunks still with '– Page':", left_page)
print("Chunks still with the ASA footer:", left_footer)