from rag import search_rules

questions = [
    "Can a cosmetic product claim to cure acne?",
    "Can a doctor appear in a cosmetic advertisement?",
    "Can I say my cream removes wrinkles permanently?",
    "What proof do I need for an advertising claim?",
]

for question in questions:
    print("\n=====", question)
    for doc in search_rules(question):
        print(f"\n[{doc.score:.3f}] {doc.meta['source']} | page {doc.meta['page_number']}")
        print(doc.content[:250])