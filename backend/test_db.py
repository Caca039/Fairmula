from db import checks, find_checks, save_check

#Save one example check
check_id = save_check({
    "product_name": "Test Niacinamide Serum",
    "planned_price_rm": 89,
    "predicted_price_rm": 65.92,
    "claims": [{"claim": "Treats acne", "verdict": "Not allowed"}],
})
print("1. Saved with id:", check_id)

#Find it again with only a part of the name
found = find_checks("niacinamide")
print("2. Found:", found[0]["product_name"], "| RM", found[0]["planned_price_rm"], "|", found[0]["claims"])

#A product that was never checked
print("3. Unknown product:", find_checks("lipstick"))

#Remove the example so that the real history stays clean
checks.delete_many({"product_name": "Test Niacinamide Serum"})
print("4. After cleaning:", find_checks("Test Niacinamide Serum"))