import logging
import os
from typing import Annotated

import requests
from dotenv import load_dotenv
from haystack.components.agents import Agent
from haystack.components.generators.chat import FallbackChatGenerator
from haystack.dataclasses import ChatMessage
from haystack.tools import tool
from haystack_integrations.components.generators.google_genai import GoogleGenAIChatGenerator

from rag import GEMINI_MODELS, search_rules

load_dotenv()  #reads the settings from the .env file
logging.getLogger("haystack").setLevel(logging.ERROR)

#Where our own API is running. Docker can give a different address later
API_URL = os.getenv("API_URL", "http://127.0.0.1:8000")


#Tool 1: ask the price model through the /predict endpoint
@tool
def predict_price(
    ingredients: Annotated[str, "Full ingredient list, separated by commas"],
    size_ml: Annotated[float, "Product size in ml, more than 0 and up to 1000"],
    product_type: Annotated[str, "One of: Cleansers, Eye Care, Lip Balms & Treatments, Masks, "
                                 "Moisturizers, Self Tanners, Sunscreen, Treatments (serums are Treatments)"],
    brand_tier: Annotated[str, "One of: Budget, Affordable, Mid-range, Upper, Luxury"],
) -> str:
    """Predict the market price range of a skincare product, in RM and USD, with the main reasons."""
    product = {
        "ingredients": ingredients,
        "size_ml": size_ml,
        "product_type": product_type,
        "brand_tier": brand_tier,
    }
    try:
        response = requests.post(f"{API_URL}/predict", json=product, timeout=30)
    except requests.exceptions.RequestException:
        return "The price model cannot be reached. Do not guess a price."

    #For example, a product type that the model doesn't know
    if response.status_code != 200:
        return f"No prediction. The input was rejected: {response.json()['detail']}"

    result = response.json()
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

    #How far the planned price is from the predicted price, in percent
    gap = (planned_price_rm - predicted_price_rm) / predicted_price_rm * 100
    direction = "above" if gap >= 0 else "below"

    if planned_price_rm < low_rm:
        position = "BELOW the predicted range"
    elif planned_price_rm > high_rm:
        position = "ABOVE the predicted range"
    else:
        position = "INSIDE the predicted range"
    return (
        f"The planned price RM{planned_price_rm:.2f} is {position} "
        f"(RM{low_rm:.2f} to RM{high_rm:.2f}). "
        f"It is {abs(gap):.1f}% {direction} the predicted price of RM{predicted_price_rm:.2f}."
    )


#The rules that the agent must follow
SYSTEM_PROMPT = """You are Fairmula, an assistant that helps skincare sellers in Malaysia check a price and their marketing claims.

Tools:
- Use predict_price for the price of a product. It needs the ingredients, size, product type and brand tier. If any of these is missing, ask the seller for it. Never guess it.
- Use price_gap after predict_price, only when the seller gives a planned price.
- Use search_regulations once for each marketing claim, and for questions about advertising rules.
- Use only the tools that the question needs.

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
- Do not change a verdict because the seller disagrees, and do not help to hide a claim that is not allowed.

Answer only from the tool results. Use short, simple sentences. If the question is not about skincare prices or claims, say "I can only help with skincare prices and marketing claims."
"""

#If one model is busy or out of free quota, the next model is tried
llm = FallbackChatGenerator(chat_generators=[
    GoogleGenAIChatGenerator(model=m, generation_kwargs={"temperature": 0}, timeout=60)
    for m in GEMINI_MODELS
])

#The agent = Gemini + the tools + the rules. It stops after 10 steps at most
agent = Agent(
    chat_generator=llm,
    tools=[predict_price, search_regulations, price_gap],
    system_prompt=SYSTEM_PROMPT,
    max_agent_steps=10,
)


def ask_agent(question):
    result = agent.run(messages=[ChatMessage.from_user(question)])
    #The names of the tools that the agent decided to use
    tools_used = [call.tool_name for msg in result["messages"] for call in msg.tool_calls]
    #The answer is empty if the agent reaches 10 steps before it finishes
    answer = result["last_message"].text or "I could not finish this request. Please ask a simpler question."
    return {"answer": answer, "tools_used": tools_used}