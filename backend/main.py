import os
import re
import json
import joblib
import numpy as np
import pandas as pd
import shap
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from pymongo.errors import PyMongoError
from threading import Lock
from typing import Literal
from agent import ask_agent
from brief import BRIEF_FOLDER
from db import find_checks, save_chat
from rag import ask_rules

load_dotenv()  #reads USD_TO_MYR from the .env file
USD_TO_MYR = float(os.getenv("USD_TO_MYR", "4.40"))

app = FastAPI(title="Fairmula API")

#Only our own website may call this API from a browser
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5500", "http://localhost:5500"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

#Load the trained model and its details once, when the server starts
model = joblib.load("model.joblib")
with open("model_info.json") as f:
    model_info = json.load(f)

#Typical percentage error of the model (it predicts log price, so errors are proportional)
ERROR_FACTOR = float(np.exp(model_info['mae_log']))

#100 training products. Together they are the "typical product" that SHAP compares with
background = pd.read_csv("background.csv")[model_info['feature_columns']].astype(float)


def predict_log_price(rows):
    #SHAP sends plain numbers, so put the column names back first
    return model.predict(pd.DataFrame(rows, columns=model_info['feature_columns']))


explainer = shap.Explainer(predict_log_price, shap.maskers.Independent(background, max_samples=100),
                           algorithm="permutation")

#Only one request at a time can use the random numbers and SHAP. The other requests wait a moment
explain_lock = Lock()


#Describe the input that the API expects with limits on the values
class ProductInput(BaseModel):
    ingredients: str = Field(min_length=3, description="Full ingredient list, separated by commas")
    size_ml: float = Field(gt=0, le=1000, description="Size in ml (1 oz = 29.57 ml)")
    product_type: str = Field(description="e.g. Moisturizers, Treatments, Cleansers")
    brand_tier: str = Field(description="Budget, Affordable, Mid-range, Upper or Luxury")


def build_features(data):
    #Same steps as in the notebook: clean the text, split into ingredients, clean each name
    text = data.ingredients.strip("[]'.").lower()
    items = re.split(r',\s+(?![^()]*\))', text)
    items = [i.strip(' *.') for i in items]

    row = {}
    row['n_ingredients'] = len(items)

    #Key active ingredients (0/1) and how many there are
    for col, word in model_info['actives'].items():
        row[col] = 1 if re.search(word, text) else 0
    row['n_actives'] = sum(row[col] for col in model_info['actives'] if col != 'has_fragrance')

    #Size and brand positioning (Budget = 0 ... Luxury = 4)
    row['size_ml'] = data.size_ml
    row['brand_level'] = model_info['brand_tiers'].index(data.brand_tier)

    #Top 100 ingredients (0/1)
    for name in model_info['top_ingredients']:
        row['ing_' + name] = 1 if name in items else 0

    #Product type (one 0/1 column per type)
    for product_type in model_info['product_types']:
        row['secondary_category_' + product_type] = 1 if product_type == data.product_type else 0

    #Same columns, in the same order, as during training
    return pd.DataFrame([row], columns=model_info['feature_columns'])


def explain_price(features, data):
    #One SHAP value per column: how much it moves the log price up or down
    with explain_lock:
        np.random.seed(42)  #the same product always gets the same reasons
        result = explainer(features, max_evals=5 * (2 * features.shape[1] + 1), silent=True)
    values = pd.Series(result.values[0], index=features.columns)

    #Add the 123 values together into 5 groups that a seller can understand
    type_columns = [c for c in values.index if c.startswith('secondary_category_')]
    main_columns = ['brand_level', 'size_ml', 'n_ingredients']
    groups = {
        f"Brand positioning ({data.brand_tier})": values['brand_level'],
        f"Size ({data.size_ml:g} ml)": values['size_ml'],
        f"Number of ingredients ({features['n_ingredients'].iloc[0]})": values['n_ingredients'],
        f"Product type ({data.product_type})": values[type_columns].sum(),
        "Which ingredients it contains": values.drop(type_columns + main_columns).sum(),
    }

    #Log price -> percent, then keep the 3 strongest reasons
    reasons = [{"factor": name, "effect_percent": round((float(np.exp(v)) - 1) * 100, 1)}
               for name, v in sorted(groups.items(), key=lambda g: abs(g[1]), reverse=True)]
    typical_price = float(np.exp(result.base_values[0]))
    return typical_price, reasons[:3]


@app.get("/model-info")
def get_model_info():
    #Short summary for the app's sidebar (the full feature list is too long to show)
    return {
        "model_name": model_info["model_name"],
        "test_r2": model_info["test_r2"],
        "cv_r2": model_info["cv_r2"],
        "mae_usd": model_info["mae_usd"],
        "typical_error_percent": round((ERROR_FACTOR - 1) * 100, 1),
        "number_of_features": len(model_info["feature_columns"]),
        "product_types": model_info["product_types"],
        "brand_tiers": model_info["brand_tiers"],
        "usd_to_myr": USD_TO_MYR,
    }


@app.post("/predict")
def predict(data: ProductInput):
    #Limits: only product types and tiers the model knows
    if data.product_type not in model_info['product_types']:
        raise HTTPException(status_code=400, detail=f"product_type must be one of {model_info['product_types']}")
    if data.brand_tier not in model_info['brand_tiers']:
        raise HTTPException(status_code=400, detail=f"brand_tier must be one of {model_info['brand_tiers']}")

    features = build_features(data)

    #How many ingredients the model knows from its top 100 list. Without any known ingredient, the price would be a guess
    product = features.iloc[0]
    known = int(sum(product['ing_' + name] for name in model_info['top_ingredients']))
    has_active = any(product[col] for col in model_info['actives'])
    if known == 0 and not has_active:
        raise HTTPException(status_code=400, detail="None of these ingredients were recognised, so the price would not be "
                                                    "reliable. Please check the ingredient list.")

    #The model predicts log(price), so convert back to dollars
    predicted = float(np.exp(model.predict(features)[0]))

    #Price range = prediction divided / multiplied by the typical percentage error
    low = predicted / ERROR_FACTOR
    high = predicted * ERROR_FACTOR

    #Why this price? Compared with a typical product
    typical_price, reasons = explain_price(features, data)

    return {
        "predicted_price_usd": round(predicted, 2),
        "range_usd": [round(low, 2), round(high, 2)],
        "predicted_price_myr": round(predicted * USD_TO_MYR, 2),
        "range_myr": [round(low * USD_TO_MYR, 2), round(high * USD_TO_MYR, 2)],
        "typical_error_percent": round((ERROR_FACTOR - 1) * 100, 1),
        "brand_tier": data.brand_tier,
        "typical_product_myr": round(typical_price * USD_TO_MYR, 2),
        "top_reasons": reasons,
        "known_ingredients": known,
        "total_ingredients": int(product['n_ingredients']),
        "note": "Market benchmark from US specialty-retail prices (Sephora, 2023), converted to RM. "
                "Not a Malaysian market price.",
    }

#Input and output of the question-answering endpoint
class Question(BaseModel):
    text: str = Field(min_length=3, max_length=1000, description="A question about cosmetic claims or advertising")

class RuleAnswer(BaseModel):
    answer: str
    sources: list[str]

#A quick check that the server is running
@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/qa", response_model=RuleAnswer)
def qa(question: Question):
    try:
        return ask_rules(question.text)
    except Exception as error:
        #For example, all Gemini models are busy or out of free quota
        print("QA error:", error)
        raise HTTPException(status_code=503, detail="The AI service is busy or out of free quota. Please try again later.")


#Input and output of the agent endpoint. history = the earlier messages of the chat
class ChatItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AgentQuestion(BaseModel):
    text: str = Field(min_length=3, max_length=5000, description="A question about a product, its price or its claims")
    history: list[ChatItem] = Field(default=[], description="Earlier messages, oldest first")


class AgentAnswer(BaseModel):
    answer: str
    tools_used: list[str]
    brief_file: str | None


@app.post("/ask", response_model=AgentAnswer)
def ask(question: AgentQuestion):
    #Only the last 10 messages are sent, to save free quota
    history = [item.model_dump() for item in question.history[-10:]]
    try:
        result = ask_agent(question.text, history)
    except Exception as error:
        #For example, all Gemini models are busy or out of free quota
        print("Agent error:", error)
        raise HTTPException(status_code=503, detail="The AI service is busy or out of free quota. Please try again later.")

    #Save the question and the answer. If MongoDB is off, the user still gets the answer
    try:
        save_chat(question.text, result["answer"], result["tools_used"])
    except PyMongoError:
        print("This chat was not saved, because the database is not running.")
    return result


#Earlier checks for the history page
@app.get("/history")
def history(product_name: str = ""):
    try:
        return find_checks(product_name, limit=20)
    except PyMongoError:
        raise HTTPException(status_code=503, detail="The database is not running.")


#Download a PDF brief. Only names made by create_brief are accepted, so other files stay private
@app.get("/briefs/{file_name}")
def download_brief(file_name: str):
    path = os.path.join(BRIEF_FOLDER, file_name)
    if not re.fullmatch(r"\d{8}_\d{6}_[a-z0-9_]+\.pdf", file_name) or not os.path.exists(path):
        raise HTTPException(status_code=404, detail="This brief was not found.")
    return FileResponse(path, media_type="application/pdf", filename=file_name)