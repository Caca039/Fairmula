import requests

URL = "http://127.0.0.1:8000"

#Part 1: checks that don't use Gemini
print("1. Health:", requests.get(f"{URL}/health").json())

checks = requests.get(f"{URL}/history").json()
print("2. Checks in the history:", len(checks))

bad = requests.post(f"{URL}/ask", json={"question": "Hello"})
print("3. Wrong key:", bad.status_code)

missing = requests.get(f"{URL}/briefs/main.py")
print("4. A file that is not a brief:", missing.status_code, missing.json())

#Part 2: the agent checks a product and creates a brief
question = """Please check my product and create a PDF brief.
Product name: Calm Barrier Serum. Size: 30 ml. Brand: Budget. Planned price: RM75.
Ingredients: Aqua (Water), Niacinamide, Pentylene Glycol, Zinc PCA, Xanthan Gum, Phenoxyethanol, Chlorphenesin.
Claims: "Cures eczema" and "Helps to reduce wrinkles"."""
response = requests.post(f"{URL}/ask", json={"text": question}, timeout=300)
print("\n5. Agent:", response.status_code)
result = response.json()
if response.status_code != 200:
    print(result["detail"])
else:
    print(result["answer"])
    print("Tools used:", result["tools_used"])
    print("Brief file:", result["brief_file"])

    if result["brief_file"]:
        pdf = requests.get(f"{URL}/briefs/{result['brief_file']}")
        print("Download:", pdf.status_code, pdf.headers["content-type"])

    #Part 3: the agent must remember which product "this product" is
    history = [
        {"role": "user", "content": question},
        {"role": "assistant", "content": result["answer"]},
    ]
    response = requests.post(f"{URL}/ask", timeout=300,
                             json={"text": "Did I save an earlier check of this product?", "history": history})
    print("\n6. Follow-up:", response.status_code)
    result = response.json()
    print(result.get("answer", result.get("detail")))
    print("Tools used:", result.get("tools_used"))