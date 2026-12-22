from agent import predict_price, search_regulations, price_gap

INGREDIENTS = ("Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Dimethyl Isosorbide, "
               "Tamarindus Indica Seed Gum, Xanthan Gum, Isoceteth-20, Ethoxydiglycol, "
               "Phenoxyethanol, Chlorphenesin.")

#What the AI sees about a tool: its name, description and inputs
print("TOOL:", predict_price.name, "|", predict_price.description)
print(predict_price.parameters)

print("\n1. A normal product")
print(predict_price.invoke(ingredients=INGREDIENTS, size_ml=30, product_type="Treatments", brand_tier="Budget"))

print("\n2. A product type the model doesn't know")
print(predict_price.invoke(ingredients=INGREDIENTS, size_ml=30, product_type="Toner", brand_tier="Budget"))

print("\n3. Search the rules for a claim")
print(search_regulations.invoke(question="Can I say my serum treats acne?"))

print("\n4. A planned price of RM120")
print(price_gap.invoke(planned_price_rm=120, predicted_price_rm=65.92, low_rm=50.22, high_rm=86.52))

print("\n5. A planned price of RM60")
print(price_gap.invoke(planned_price_rm=60, predicted_price_rm=65.92, low_rm=50.22, high_rm=86.52))

print("\n6. A price that is not possible")
print(price_gap.invoke(planned_price_rm=-5, predicted_price_rm=65.92, low_rm=50.22, high_rm=86.52))