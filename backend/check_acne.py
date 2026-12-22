from rag import retrieval, document_store

question = "Can a cosmetic product claim to cure acne?"

#Rank ALL chunks for this question, not only the top 4
total = document_store.count_documents()
result = retrieval.run({
    "text_embedder": {"text": question},
    "retriever": {"top_k": total},
})
docs = result["retriever"]["documents"]

#Show the position of every chunk that mentions acne
for rank, doc in enumerate(docs, start=1):
    if "acne" in doc.content.lower():
        print(f"Rank {rank} of {total} | score {doc.score:.3f} | {doc.meta['source']} | page {doc.meta['page_number']}")

#Show the full claims list, to see if the heading is included
print("\n===== Annex I Part 8, pages 3 to 5 =====")
pages = [doc for doc in docs
         if "part8" in doc.meta["source"] and doc.meta["page_number"] in [3, 4, 5]]
for doc in sorted(pages, key=lambda d: d.meta["page_number"]):
    print(f"\n--- page {doc.meta['page_number']} ---")
    print(doc.content)