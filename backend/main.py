import os
import re
import json
import joblib
import numpy as np
import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from rag import ask_rules

load_dotenv()  #reads USD_TO_MYR from the .env file
USD_TO_MYR = float(os.getenv("USD_TO_MYR", "4.40"))

app = FastAPI(title="Fairmula API")

#Load the trained model and its details once, when the server starts 
model = joblib.load("model.joblib")
with open("model_info.json") as f:
    model_info = json.load(f)

#Typical percentage error of the model (it predicts log price, so errors are proportional)
ERROR_FACTOR = float(np.exp(model_info['mae_log']))


#Describe the input that the API expects with limits on the values
class ProductInput(BaseModel):
    ingredients: str = Field(min_length=3, description="Full ingredient list, separated by commas")
    size_ml: float = Field(gt=0, le=1000, description="Size in ml (1 oz = 29.57 ml)")
    product_type: str = Field(description="e.g. Moisturizers, Treatments, Cleansers")
    brand_tier: str = Field(description="Budget, Affordable, Mid-range, Upper or Luxury")


def build_features(data):
    #Same steps as Day 3: clean the text, split into ingredients, clean each name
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

    #The model predicts log(price), so convert back to dollars
    predicted = float(np.exp(model.predict(features)[0]))

    #Price range = prediction divided / multiplied by the typical percentage error
    low = predicted / ERROR_FACTOR
    high = predicted * ERROR_FACTOR

    return {
        "predicted_price_usd": round(predicted, 2),
        "range_usd": [round(low, 2), round(high, 2)],
        "predicted_price_myr": round(predicted * USD_TO_MYR, 2),
        "range_myr": [round(low * USD_TO_MYR, 2), round(high * USD_TO_MYR, 2)],
        "typical_error_percent": round((ERROR_FACTOR - 1) * 100, 1),
        "brand_tier": data.brand_tier,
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