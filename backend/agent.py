import logging
import os
import re
from typing import Annotated

import requests
from dotenv import load_dotenv
from haystack.components.agents import Agent
from haystack.components.generators.chat import FallbackChatGenerator
from haystack.dataclasses import ChatMessage
from haystack.tools import tool
from haystack_integrations.components.generators.google_genai import GoogleGenAIChatGenerator
from pymongo.errors import PyMongoError

from brief import MALAYSIA_TIME, create_brief
from db import find_checks, save_check
from rag import GEMINI_MODELS, search_rules

load_dotenv()  #reads the settings from the .env file
logging.getLogger("haystack").setLevel(logging.ERROR)

#Where our own API is running. Docker can give a different address later
API_URL = os.getenv("API_URL", "http://127.0.0.1:8000")

#The choices that the tools accept
PRODUCT_TYPES = ("One of: Cleansers, Eye Care, Lip Balms & Treatments, Masks, Moisturizers, "
                 "Self Tanners, Sunscreen, Treatments (serums are Treatments)")
BRAND_TIERS = "One of: Budget, Affordable, Mid-range, Upper, Luxury"
VERDICTS = ["Allowed", "Needs proof", "Not allowed", "Unclear"]


def call_predict(ingredients, size_ml, product_type, brand_tier):
    #Returns (result, error). One of them is always None
    product = {
        "ingredients": ingredients,
        "size_ml": size_ml,
        "product_type": product_type,
        "brand_tier": brand_tier,
    }
    try:
        response = requests.post(f"{API_URL}/predict", json=product, timeout=30)
    except requests.exceptions.RequestException:
        return None, "The price model cannot be reached. Do not guess a price."

    #For example, a product type that the model doesn't know
    if response.status_code != 200:
        return None, f"No prediction. The input was rejected: {response.json()['detail']}"
    return response.json(), None


def compare_price(planned, predicted, low, high):
    #Where the planned price is, and how far it is from the predicted price in percent
    if planned < low:
        position = "below"
    elif planned > high:
        position = "above"
    else:
        position = "inside"
    return position, (planned - predicted) / predicted * 100


#Tool 1: ask the price model through the /predict endpoint
@tool
def predict_price(
    ingredients: Annotated[str, "Full ingredient list, separated by commas"],
    size_ml: Annotated[float, "Product size in ml, more than 0 and up to 1000"],
    product_type: Annotated[str, PRODUCT_TYPES],
    brand_tier: Annotated[str, BRAND_TIERS],
) -> str:
    """Predict the market price range of a skincare product, in RM and USD, with the main reasons."""
    result, error = call_predict(ingredients, size_ml, product_type, brand_tier)
    if error:
        return error

    low_rm, high_rm = result["range_myr"]
    low_usd, high_usd = result["range_usd"]
    #For example: "Brand positioning (Budget): -45.2%"
    reasons = "; ".join(f"{r['factor']}: {r['effect_percent']:+}%" for r in result["top_reasons"])
    return (
        f"Predicted price: RM{result['predicted_price_myr']:.2f} (USD {result['predicted_price_usd']:.2f}). "
        f"Price range: RM{low_rm:.2f} to RM{high_rm:.2f} (USD {low_usd:.2f} to {high_usd:.2f}). "
        f"Typical error: {result['typical_error_percent']}%. "
        f"Main reasons, compared with a typical product of RM{result['typical_product_myr']:.2f}: {reasons}. "
        f"Note: {result['note']}"
    )


#Tool 2: find the closest rules in the regulation documents (search only, no Gemini)
@tool
def search_regulations(
    question: Annotated[str, "One marketing claim or one question about advertising rules"],
) -> str:
    """Search the Malaysian cosmetic claim and advertising rules. Use it once for each claim."""
    documents = search_rules(question)
    if not documents:
        return "No rule was found."
    lines = [f"[{doc.meta['source']}, page {doc.meta['pages']}] {doc.content}" for doc in documents]
    return "\n".join(lines)


#Tool 3: compare the seller's own price with the predicted range (plain Python, no AI)
@tool
def price_gap(
    planned_price_rm: Annotated[float, "The price the seller plans to charge, in RM"],
    predicted_price_rm: Annotated[float, "The predicted price in RM, from predict_price"],
    low_rm: Annotated[float, "The lowest price of the range in RM, from predict_price"],
    high_rm: Annotated[float, "The highest price of the range in RM, from predict_price"],
) -> str:
    """Compare the seller's planned price with the predicted price range. Use it after predict_price."""
    if planned_price_rm <= 0:
        return "The planned price must be more than RM0."
    if not 0 < low_rm <= predicted_price_rm <= high_rm:
        return "The predicted range is not valid. Run predict_price first."

    position, gap = compare_price(planned_price_rm, predicted_price_rm, low_rm, high_rm)
    direction = "above" if gap >= 0 else "below"
    return (
        f"The planned price RM{planned_price_rm:.2f} is {position.upper()} the predicted range "
        f"(RM{low_rm:.2f} to RM{high_rm:.2f}). "
        f"It is {abs(gap):.1f}% {direction} the predicted price of RM{predicted_price_rm:.2f}."
    )


#Tool 4: the action tool. It creates a PDF brief and saves the check in MongoDB
@tool
def generate_brief(
    product_name: Annotated[str, "Name of the product, given by the seller"],
    ingredients: Annotated[str, "Full ingredient list, separated by commas"],
    size_ml: Annotated[float, "Product size in ml, more than 0 and up to 1000"],
    product_type: Annotated[str, PRODUCT_TYPES],
    brand_tier: Annotated[str, BRAND_TIERS],
    claims: Annotated[list[str], "One text for each checked claim, in 4 parts separated by |, like this: "
                                 "claim | verdict | rule with file name and page | safer wording. "
                                 "Use - for the safer wording if it is not needed. Empty list if there are no claims."],
    planned_price_rm: Annotated[float, "The seller's planned price in RM, or 0 if not given"] = 0,
) -> str:
    """Create a PDF positioning brief and save the check. Use it only when the seller asks for a brief, report or PDF, and only after the claims are checked with search_regulations."""
    if not product_name.strip():
        return "No brief was created. Ask the seller for the product name."
    if planned_price_rm < 0:
        return "No brief was created. The planned price must be more than RM0."

    #Check that every claim has 4 parts and a valid verdict
    claim_rows = []
    for line in claims:
        parts = [part.strip() for part in line.split("|")]
        if len(parts) != 4 or parts[1] not in VERDICTS:
            return f"No brief was created. This claim is not in the correct format: {line}. The verdict must be one of {VERDICTS}."
        claim_rows.append(dict(zip(["claim", "verdict", "rule", "safer_wording"], parts)))

    #Get the price from the model again, so the AI can't change the numbers
    price, error = call_predict(ingredients, size_ml, product_type, brand_tier)
    if error:
        return f"No brief was created. {error}"

    position, gap = None, None
    if planned_price_rm:
        position, gap = compare_price(planned_price_rm, price["predicted_price_myr"], *price["range_myr"])
        gap = round(gap, 1)

    check = {
        "product_name": product_name.strip(),
        "ingredients": ingredients,
        "size_ml": size_ml,
        "product_type": product_type,
        "brand_tier": brand_tier,
        "planned_price_rm": planned_price_rm,
        "price": price,
        "price_position": position,
        "gap_percent": gap,
        "claims": claim_rows,
    }
    check["brief_file"] = create_brief(check)
    try:
        save_check(check)
    except PyMongoError:
        return f"The brief was created: {check['brief_file']}. It could not be saved in the history, because the database is not running."
    return f"The brief was created: {check['brief_file']}. The check was saved in the history."


#Tool 5: read earlier checks from MongoDB
@tool
def lookup_history(
    product_name: Annotated[str, "Product name or a part of it. Leave empty for the latest checks"] = "",
) -> str:
    """Find up to 5 earlier product checks that were saved with a brief, newest first."""
    try:
        documents = find_checks(product_name.strip(), limit=5)
    except PyMongoError:
        return "The history cannot be reached, because the database is not running."
    if not documents:
        return "No earlier check was found."

    lines = []
    for doc in documents:
        low, high = doc["price"]["range_myr"]
        planned = f"RM{doc['planned_price_rm']:.2f}" if doc["planned_price_rm"] else "not given"
        verdicts = "; ".join(f"{c['claim']}: {c['verdict']}" for c in doc["claims"]) or "none"
        date = doc["created_at"].astimezone(MALAYSIA_TIME)
        lines.append(
            f"{date:%d %b %Y %H:%M} | {doc['product_name']} | {doc['product_type']}, {doc['size_ml']:g} ml, {doc['brand_tier']} | "
            f"Range RM{low:.2f} to RM{high:.2f} | Planned price: {planned} | Claims: {verdicts} | File: {doc['brief_file']}"
        )
    return "\n".join(lines)


#The rules that the agent must follow
SYSTEM_PROMPT = """You are Fairmula, an assistant that helps skincare sellers in Malaysia check a price and their marketing claims.

Tools:
- Use predict_price for the price of a product. It needs the ingredients, size, product type and brand tier. If any of these is missing, ask the seller for it. Never guess it.
- Use price_gap after predict_price, only when the seller gives a planned price.
- Use search_regulations once for each marketing claim, and for questions about advertising rules.
- Use generate_brief only when the seller asks for a brief, report or PDF. Check every claim first. If the product name is missing, ask for it.
- Say that a brief was created only if generate_brief says so.
- Use lookup_history when the seller asks about earlier checks.
- Use only the tools that the question needs.
- If the message has no meaning, do not use any tool. Ask the user to write it again. If it only has spelling mistakes, answer normally.

Prices:
- If the seller gives a planned price, first say if it is inside, above or below the range, and by how many percent it differs from the predicted price.
- Give the predicted price and the full range in RM, and say that it is a benchmark from US prices, not a Malaysian market price.
- Explain the price with the reasons from predict_price. Say that they show patterns in the data, not proof of what customers will pay.
- If a tool gives no prediction, explain why and do not give a price.

Claims:
- Give each claim one verdict: Allowed, Needs proof, Not allowed, or Unclear.
- Compare the exact wording of the claim with the rules, and cite the file name and page.
- If the claim is stronger than an ALLOWED claim, for example because it adds 'permanently', 'cures' or '100%', do not call it Allowed.
- If the claim is not allowed, suggest safer wording based on an ALLOWED claim that the tool found.
- If the rules found do not cover the claim, the verdict is Unclear. Tell the seller to check with NPRA.
- If a rule search fails, search again once. If it fails again, the verdict is Unclear. Never give a verdict from memory.
- Do not change a verdict because the seller disagrees, and do not help to hide a claim that is not allowed.
- Each rule starts with a product type. Use only rules that match the seller's product, or rules for "Any cosmetic product". For serums, creams and other skincare, use "Skin product". If no ALLOWED claim matches, say that no safer wording was found.
Answer only from the tool results. Use short, simple sentences. If the question is not about skincare prices, claims, briefs or earlier checks, say "I can only help with skincare prices and marketing claims."
"""

#If one model is busy or out of free quota, the next model is tried
llm = FallbackChatGenerator(chat_generators=[
    GoogleGenAIChatGenerator(model=m, generation_kwargs={"temperature": 0}, timeout=60)
    for m in GEMINI_MODELS
])

#The agent = Gemini + the tools + the rules. It stops after 10 steps at most
agent = Agent(
    chat_generator=llm,
    tools=[predict_price, search_regulations, price_gap, generate_brief, lookup_history],
    system_prompt=SYSTEM_PROMPT,
    max_agent_steps=10,
)


def ask_agent(question, history=None):
    #Earlier messages come first, so the agent understands questions like "What about this product?"
    messages = []
    for item in history or []:
        if item["role"] == "user":
            messages.append(ChatMessage.from_user(item["content"]))
        else:
            messages.append(ChatMessage.from_assistant(item["content"]))
    messages.append(ChatMessage.from_user(question))
    result = agent.run(messages=messages)

    #The names of the tools that the agent decided to use
    tools_used = [call.tool_name for msg in result["messages"] for call in msg.tool_calls]

    #The file name of the PDF, if generate_brief created one
    brief_file = None
    for msg in result["messages"]:
        for tool_result in msg.tool_call_results:
            if tool_result.origin.tool_name == "generate_brief":
                found = re.search(r"created: (\w+\.pdf)", str(tool_result.result))
                if found:
                    brief_file = found.group(1)

    #The answer is empty if the agent reaches 10 steps before it finishes
    answer = result["last_message"].text or "I could not finish this request. Please ask a simpler question."
    return {"answer": answer, "tools_used": tools_used, "brief_file": brief_file}