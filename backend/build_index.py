import csv
import logging
from collections import Counter
from dataclasses import replace
from pathlib import Path
from transformers.utils import logging as hf_logging
from haystack import Document, Pipeline
from haystack.components.converters import PyPDFToDocument
from haystack.components.preprocessors import DocumentCleaner, DocumentSplitter
from haystack.components.writers import DocumentWriter
from haystack.document_stores.types import DuplicatePolicy
from haystack_integrations.components.embedders.sentence_transformers import (
    SentenceTransformersDocumentEmbedder,
)
from haystack_integrations.document_stores.chroma import ChromaDocumentStore

#Hide progress bars and warnings so the output is easier to read
hf_logging.disable_progress_bar()
logging.getLogger("haystack").setLevel(logging.ERROR)

MODEL = "sentence-transformers/all-MiniLM-L6-v2"
CLAIMS_PDF = "npra_annex1_part8_cosmetic_claims.pdf"
CLAIMS_TABLE = "../docs/npra_claims_table.csv"

#Step 1: load every PDF in the docs folder as a Haystack Document
file_paths = sorted(Path("../docs").glob("*.pdf"))
converter = PyPDFToDocument()
documents = converter.run(sources=file_paths)["documents"]

print("Number of documents:", len(documents))
for doc in documents:
    print(Path(doc.meta["file_path"]).name, "|", len(doc.content.split()), "words")


#Step 2: empty the claims table pages (4 to 9), because the PDF text mixes the two columns
#The pages stay in place as blank pages, so the other page numbers remain correct
def blank_table_pages(doc):
    if Path(doc.meta["file_path"]).name != CLAIMS_PDF:
        return doc
    pages = doc.content.split("\f")
    for number in range(4, 10):
        pages[number - 1] = ""
    return replace(doc, content="\f".join(pages))


documents = [blank_table_pages(doc) for doc in documents]

#Step 3: clean the text (empty lines, extra spaces, page headers, footers and page labels)
cleaner = DocumentCleaner(
    remove_empty_lines=True,
    remove_extra_whitespaces=True,
    remove_repeated_substrings=True,
    remove_regex=r"–\s*Page\s*\d+|Page\s*\d+\s*of\s*\d+|Malaysian Code of Advertising Practice\s+\d+(?:\s+[A-Z][A-Z&]+)+",
)
cleaned = cleaner.run(documents=documents)["documents"]

#Step 4: split into chunks of 150 words, with 30 words repeated between chunks
splitter = DocumentSplitter(split_by="word", split_length=150, split_overlap=30)
chunks = splitter.run(documents=cleaned)["documents"]

#Remove table-of-contents chunks (they contain long rows of dots like "Part 5 ........ 50")
chunks = [chunk for chunk in chunks if "....." not in chunk.content]


#A chunk can continue onto the next page, so save every page it covers, e.g. "17-19"
def page_range(chunk):
    first = chunk.meta["page_number"]
    last = first + chunk.content.strip().count("\f")
    return str(first) if first == last else f"{first}-{last}"


#Tidy each chunk: single spaces, and keep only the source file name and page numbers
chunks = [
    Document(
        content=" ".join(chunk.content.split()),
        meta={
            "source": Path(chunk.meta["file_path"]).name,
            "page_number": chunk.meta["page_number"],
            "pages": page_range(chunk),
        },
    )
    for chunk in chunks
]

#Step 5: add the claims table, one chunk per claim, each with a clear verdict
with open(CLAIMS_TABLE, encoding="utf-8") as f:
    for row in csv.DictReader(f):
        chunks.append(Document(
            content=f"{row['product_type']} - {row['verdict']} claim: {row['claim']}",
            meta={"source": CLAIMS_PDF, "page_number": int(row["page"]), "pages": row["page"]},
        ))

print("\nNumber of chunks:", len(chunks))
counts = Counter(chunk.meta["source"] for chunk in chunks)
for name, count in counts.items():
    print(name, "|", count, "chunks")

#Step 6: store the chunks and their embeddings in Chroma (saved to the chroma_db folder)
document_store = ChromaDocumentStore(
    collection_name="fairmula_rules",
    persist_path="chroma_db",
    distance_function="cosine",
)
embedder = SentenceTransformersDocumentEmbedder(model=MODEL, progress_bar=False)
writer = DocumentWriter(document_store=document_store, policy=DuplicatePolicy.OVERWRITE)

indexing = Pipeline()
indexing.add_component("embedder", embedder)
indexing.add_component("writer", writer)
indexing.connect("embedder.documents", "writer.documents")
indexing.run({"embedder": {"documents": chunks}})

print("\nChunks stored in Chroma:", document_store.count_documents())