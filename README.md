# Fairmula

Fairmula is a web app that helps skincare sellers in Malaysia set a fair price and write safe marketing claims. It predicts a price range from a product's ingredients, size, type and brand positioning, and it checks each claim against Malaysian cosmetic advertising rules. It then saves the result and creates a PDF brief that the seller can download.

## Screenshots

**Home page**

![Home page with a serum bottle and the text "Price it fairly. Say it safely."](screenshot/home.png)

**Check a product: the form**

![Form with product name, type, size, ingredients, brand positioning, planned price and claims](screenshot/check.png)

**Result: price range and main reasons**

![Predicted price range from RM113.82 to RM196.09, with the planned price and three main reasons](screenshot/result.png)

**Result: claims and PDF brief**

![Table with a verdict, a rule and safer wording for each claim, and a button to download the PDF brief](screenshot/claims.png)

**History**

![History page with one saved check and its verdicts](screenshot/history.png)

## Run it with Docker

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it.
2. Download [compose.yaml](compose.yaml) and [.env.example](.env.example) into the same empty folder.
3. Rename `.env.example` to `.env`. The name must be exactly `.env`, without `.txt` at the end.
4. Get a free Google Gemini key from [Google AI Studio](https://aistudio.google.com/). Open `.env` and replace `your_gemini_api_key_here` with your key. Never share this file.
5. Open a terminal in this folder and run:

   ```
   docker compose up -d
   ```

   The first start downloads about 1.1 GB, so it can take several minutes.
6. Open http://127.0.0.1:5500 in your browser.

To stop the app:

```
docker compose down
```

Your saved checks and PDF briefs are kept. Do not add `-v` to this command, because `-v` deletes them.

## How it works

| Part | What it does |
|---|---|
| Website | Three pages in plain HTML, CSS and JavaScript: home, check a product (with a chat), and history. |
| FastAPI backend | Receives requests from the website and connects all the other parts. |
| Price model | A Gradient Boosting model from scikit-learn. It predicts a price range, and SHAP shows the three main reasons. |
| Rules search | Finds the rules that are closest to a claim. The rules come from five NPRA and ASA Malaysia documents and are stored in Chroma, a vector database. |
| AI agent | Google Gemini with five tools, built with Haystack. It decides which tools a question needs. |
| MongoDB | Stores the product checks and the chat questions and answers. |
| Docker | Runs the website, the backend and MongoDB as three containers. |

The five tools of the AI agent:

| Tool | Job |
|---|---|
| `predict_price` | Gets the price range and the main reasons from the price model |
| `search_regulations` | Finds the rules for a claim |
| `price_gap` | Compares the planned price with the predicted range |
| `generate_brief` | Creates the PDF brief and saves the check |
| `lookup_history` | Finds earlier checks |

Each claim gets one of four verdicts: Allowed, Needs proof, Not allowed or Unclear.

## API endpoints

The backend runs at http://127.0.0.1:8000. You can try the endpoints at http://127.0.0.1:8000/docs.

| Endpoint | What it does | Uses Gemini |
|---|---|---|
| `GET /health` | Shows that the backend is running | No |
| `GET /model-info` | Gives the results and settings of the price model | No |
| `POST /predict` | Predicts a price range and gives the main reasons | No |
| `POST /qa` | Answers one question about the rules, with sources | Yes |
| `POST /ask` | Sends a question to the AI agent | Yes |
| `GET /history` | Lists the 20 newest checks, with an optional search by product name | No |
| `GET /briefs/{file_name}` | Downloads a PDF brief | No |

## Price model results

The model learned from 1,404 skincare products and was tested on 351 other products. It uses 123 features, such as the brand positioning, the size, the product type and 100 common ingredients.

| Measure | Result | Meaning |
|---|---|---|
| Test R² | 0.736 | The model explains about 74% of the differences in log price between products it had not seen. A perfect score is 1. |
| Cross-validation R² | 0.747 | The average score of five tests on different parts of the training data. It is close to the test score. |
| Mean absolute error | USD 15.21 | On average, a predicted price is USD 15.21 away from the real price. |
| Typical error | 31.3% | The average error as a percentage. Fairmula uses it to calculate the price range. |

The cross-validation score (0.747) is a little too high, because the brand groups were made with the prices of all training products. When the groups are made again inside each fold, the score is 0.723. The test R² (0.736) is not affected, so it is the main result.

Log price is the logarithm of the price. The model learns from it because a few luxury products are very expensive, and the logarithm makes their effect smaller. Both R² scores are calculated on log price, not on the price in USD. The first three numbers are saved in [backend/model_info.json](backend/model_info.json), and the typical error is calculated from `mae_log` in the same file. The training steps are in [notebooks/02_model.ipynb](notebooks/02_model.ipynb).

## Run it without Docker

You need Python 3.11, and Docker or your own MongoDB for the database.

1. Download this repository and open a terminal in its main folder.
2. Copy `.env.example`, name the copy `.env`, and add your Gemini key.
3. Install the packages:

   ```
   cd backend
   python -m pip install -r requirements.txt
   ```

4. Create the rules index. The `chroma_db` folder is not on GitHub, so you must do this once before the first start:

   ```
   python build_index.py
   ```

   This reads the documents in `docs/` and saves 350 text chunks in `backend/chroma_db/`. It also downloads a small embedding model the first time. It does not use Gemini.
5. Start MongoDB:

   ```
   docker run -d --name fairmula-mongo -p 127.0.0.1:27017:27017 -v fairmula-mongo-data:/data/db mongo:7
   ```

   Next time, use `docker start fairmula-mongo`.
6. Start the backend from the `backend` folder:

   ```
   python -m uvicorn main:app --port 8000
   ```

7. Open a second terminal in the main folder and start the website:

   ```
   python -m http.server 5500 --bind 127.0.0.1 --directory frontend
   ```

8. Open http://127.0.0.1:5500.

To build the Docker images yourself, do steps 1 to 4 first, because the backend image needs `chroma_db`. Then run `docker compose up -d --build` in the main folder.

## Limits

- **Prices:** the model learned from US prices (Sephora, 2023), converted to RM with a fixed rate. They are not Malaysian market prices.
- **Price range:** the real price can be outside the range. The reasons show patterns in the data, not proof of what customers will pay.
- **Claims:** Fairmula gives guidance only. It is not legal or financial advice, and AI can make mistakes. Check the final wording with NPRA or an expert before you advertise.
- **Gemini quota:** the free Gemini quota can run out. Claim checks and the chat then stop working until the quota is available again. The price model still works.

## Data sources and credits

**Price data**

- [Sephora Products and Skincare Reviews](https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews) by Nady Inky on Kaggle, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). For this project, the data was filtered to 1,755 skincare products, cleaned and changed into features. The original file is not in this repository.

**Rules**

- NPRA: [Guidelines for Control of Cosmetic Products in Malaysia](https://npra.gov.my/images/Guidelines_Central/Guidelines_on_Cosmetic/GUIDELINES_FOR_CONTROL_OF_COSMETIC_PRODUCTS_IN_MALAYSIA.pdf) (2022)
- NPRA: [Annex I Part 8, Guideline for Cosmetic Claims](https://npra.gov.my/images/Guidelines_Central/Guidelines_on_Cosmetic/Annex_I_part_8-GUIDELINE_FOR_COSMETIC_CLAIMS.pdf)
- NPRA: [Annex I Part 10, Guideline for Cosmetic Advertisement](https://npra.gov.my/images/Guidelines_Central/Guidelines_on_Cosmetic/Annex_I_part_10-_Guideline_for_Cosmetic_Advertisement.pdf) (2022)
- NPRA: [FAQ, Control of Cosmetics Advertisement in Malaysia](https://npra.gov.my/easyarticles/images/users/1277/FAQ/FAQ-USAIK-iklan.docx.pdf) (2025)
- ASA Malaysia: [Malaysian Code of Advertising Practice](https://asa.org.my/wp-content/uploads/2022/11/ManualBookR15_EN.pdf), 6th Edition

The full list, with access dates, is in [sources.md](sources.md).

**Website**

- Two effects on the home page are based on [React Bits](https://reactbits.dev) by David Haz (MIT + Commons Clause License, see [the license](frontend/vendor/react-bits/LICENSE.md)). They are rebuilt in plain JavaScript for this project: the ripples on the water ([ripple.js](frontend/js/ripple.js)) are based on RippleDistortion, and the tilting cards ([tilt.js](frontend/js/tilt.js)) are based on TiltedCard.
- [Three.js](https://threejs.org) (MIT License) draws the 3D bottle, and [GSAP](https://gsap.com) (GSAP Standard License) moves the serum drop.
- The fonts are Figtree and Marcellus (SIL Open Font License 1.1).
