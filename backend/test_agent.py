from agent import ask_agent

question = """I sell a 30 ml niacinamide serum. My brand is Budget and I plan to charge RM89.
Ingredients: Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Dimethyl Isosorbide, Tamarindus Indica Seed Gum, Xanthan Gum, Isoceteth-20, Ethoxydiglycol, Phenoxyethanol, Chlorphenesin.
My claims are "Treats acne" and "Reduces dark spots". Is my price reasonable, and can I use these claims?"""

result = ask_agent(question)
print("Answer:", result["answer"])
print("\nTools used:", result["tools_used"])