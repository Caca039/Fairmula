from rag import ask_rules

questions = [
    "Can I claim that my serum cures acne?",
    "Can I say my cream removes wrinkles permanently?",
    "Can a doctor in a white coat recommend my moisturizer in an ad?",
    "What proof do I need for an advertising claim?",
    "What is the best price for a niacinamide serum?",
]

for question in questions:
    result = ask_rules(question)
    print("\n===== Q:", question)
    print(result["answer"])
    print("\nSources:")
    for source in result["sources"]:
        print("-", source)