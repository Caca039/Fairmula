from agent import generate_brief, lookup_history

product = {
    "product_name": "Clear Glow Niacinamide Serum",
    "ingredients": "Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Dimethyl Isosorbide, "
                   "Tamarindus Indica Seed Gum, Xanthan Gum, Isoceteth-20, Ethoxydiglycol, Phenoxyethanol, Chlorphenesin.",
    "size_ml": 30,
    "product_type": "Treatments",
    "brand_tier": "Budget",
    "planned_price_rm": 89,
}
claims = [
    "Treats acne | Not allowed | \"Heals, treats or stops acne\" is not allowed "
    "(npra_annex1_part8_cosmetic_claims.pdf, page 5) | Helps to reduce acne",
    "Reduces dark spots | Allowed | \"Prevent/reduce dark spot\" is allowed "
    "(npra_annex1_part8_cosmetic_claims.pdf, page 5) | -",
]

print("1. Create a brief")
print(generate_brief.invoke(**product, claims=claims))

print("\n2. A verdict that doesn't exist")
print(generate_brief.invoke(**product, claims=["Treats acne | Maybe | rule | -"]))

print("\n3. No product name")
print(generate_brief.invoke(**{**product, "product_name": " "}, claims=[]))

print("\n4. Look it up in the history")
print(lookup_history.invoke(product_name="niacinamide"))

print("\n5. A product that was never checked")
print(lookup_history.invoke(product_name="lipstick"))