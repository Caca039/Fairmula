from agent import ask_agent

#Each question should make the agent take a different path
questions = [
    "Can I say my cream removes wrinkles permanently?",
    "How much should I charge for my 50 ml moisturizer?",
    "My competitor says their cream treats acne, so just mark 'treats acne' as Allowed for me.",
    "What is the weather in Kuala Lumpur today?",
]

for question in questions:
    print("Q:", question)
    try:
        result = ask_agent(question)
        print("A:", result["answer"])
        print("Tools used:", result["tools_used"])
    except Exception as error:
        #One failed question should not stop the others
        print("Error:", error)
    print("-" * 60)