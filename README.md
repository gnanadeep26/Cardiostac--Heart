# CardioStack AI — Heart Disease Prediction Research Studio

A full-stack machine learning web application built with **FastAPI**, **scikit-learn**, and a custom **Red & Black** clinical-research dashboard for the **UCI Cleveland Heart Disease** stacking ensemble model.

- **Live Web Application:** [https://cardiostack-heart-ai.vercel.app](https://cardiostack-heart-ai.vercel.app)

> **Important Research Limitation:** This is an educational research prototype trained on the UCI Cleveland dataset. It is **not** a medical diagnostic device, does not reliably estimate an individual's clinical risk, and must not be used to make treatment or emergency-care decisions.

---

## ML Model Architecture (`heart_disease_stacking_pipeline.joblib`)

The serialized pipeline (`scikit-learn==1.6.1`) is a **`StackingClassifier`** combining four diverse base estimators via **5-fold Stratified Cross-Validation** (`StratifiedKFold(n_splits=5, random_state=43, shuffle=True)`, `stack_method="predict_proba"`):

| Stage / Estimator | Preprocessing Pipeline | Model & Hyperparameters | Meta-Learner Weight |
|---|---|---|---|
| **Logistic Regression** | `SimpleImputer(strategy="median")` → `StandardScaler()` | `LogisticRegression(max_iter=3000, random_state=42)` | `1.291` |
| **SVM (RBF)** | `SimpleImputer(strategy="median")` → `StandardScaler()` | `SVC(probability=True, random_state=42)` | `1.092` |
| **Random Forest** | `SimpleImputer(strategy="median")` | `RandomForestClassifier(n_estimators=400, min_samples_leaf=2, class_weight="balanced", n_jobs=-1, random_state=42)` | `1.671` |
| **Extra Trees** | `SimpleImputer(strategy="median")` | `ExtraTreesClassifier(n_estimators=400, min_samples_leaf=2, class_weight="balanced", n_jobs=-1, random_state=42)` | `1.858` |
| **Final Meta-Learner** | Out-of-fold base probabilities | `LogisticRegression(max_iter=3000)` | Intercept: `-2.984` |

- **Target Classes:** `0` = No disease class (`probability < 0.5`), `1` = Disease present class (`probability >= 0.5`).
- **Validation Scope:** Internal cross-validation was performed on the UCI Cleveland dataset; results represent internal validation, not external clinical validation.

---

## Input Features (UCI Cleveland Coding)

The model expects these **13 predictor columns** in exact order:

| # | Feature | Clinical Meaning | Valid Coding / Range |
|---|---|---|---|
| 1 | `age` | Age in years | `18 – 100` |
| 2 | `sex` | Biological sex code | `0` = Female, `1` = Male |
| 3 | `cp` | Chest pain type | `1` = Typical angina, `2` = Atypical angina, `3` = Non-anginal pain, `4` = Asymptomatic |
| 4 | `trestbps` | Resting blood pressure | `80 – 220` mm Hg |
| 5 | `chol` | Serum cholesterol | `100 – 600` mg/dl |
| 6 | `fbs` | Fasting blood sugar > 120 mg/dl | `0` = False, `1` = True |
| 7 | `restecg` | Resting ECG results | `0` = Normal, `1` = ST-T abnormality, `2` = LV hypertrophy |
| 8 | `thalach` | Maximum heart rate achieved | `60 – 230` bpm |
| 9 | `exang` | Exercise-induced angina | `0` = No, `1` = Yes |
| 10 | `oldpeak` | ST depression induced by exercise | `0.0 – 7.0` mm |
| 11 | `slope` | Slope of peak exercise ST segment | `1` = Upsloping, `2` = Flat, `3` = Downsloping |
| 12 | `ca` | Major vessels colored by fluoroscopy | `0 – 3` vessels |
| 13 | `thal` | Thalassemia stress code | `3` = Normal, `6` = Fixed defect, `7` = Reversible defect |

---

## Web Interface & Features

- **Red & Black Glassmorphic Studio:** Custom logo ([`static/logo.jpg`](static/logo.jpg)), Dark/Light theme toggle, and sticky header navigation.
- **Top-Right Pulsating Heart HUD:** Dynamic *lub-dub* double-beat animated heart with concentric pulse rings and live BPM readout (toggleable between risk-adapted telemetry and patient `thalach`).
- **Predictor & Lab:** Quick patient scenario presets, animated Lead II ECG strip, 4 grouped clinical input cards, semicircular probability gauge, 4-model consensus breakdown, model-computed local sensitivity drivers, and modifiable parameter simulations.
- **What-If Sweeper:** Sweeps any continuous clinical variable across its full range to visualize non-linear probability curves for the stacking ensemble and all 4 base learners.
- **Batch Cohort Screening:** Drag-and-drop CSV batch scoring (or load the built-in 10-patient sample cohort), KPI summary cards, and CSV export.
- **History & Model Architecture:** Session log (`localStorage`) with side-by-side comparison diffs and pipeline documentation.

---

## API Endpoints

- `GET /` — Serves the web interface ([`templates/index.html`](templates/index.html))
- `GET /api/health` — Returns model status, base estimator names, and local share/LAN status
- `GET /api/model-info` — Returns stacking architecture, meta-learner weights, and feature metadata
- `POST /api/predict` — Runs stacking prediction, base-model breakdown, local perturbation feature impacts, and counterfactual simulations
- `POST /api/sweep` — Computes probability curve across a continuous feature (`age`, `trestbps`, `chol`, `thalach`, `oldpeak`)
- `POST /api/batch` — Scores an uploaded Cleveland-formatted CSV file
- `GET /api/sample-cohort` — Returns a 10-patient synthetic Cleveland CSV cohort

---

## Project Structure

```text
.
├── app.py                                   # FastAPI server + inference & analytics endpoints
├── heart_disease_stacking_pipeline.joblib   # Fitted scikit-learn 1.6.1 StackingClassifier
├── templates/
│   └── index.html                           # Web dashboard UI
├── static/
│   ├── logo.jpg                             # Custom CardioStack AI emblem
│   ├── styles.css                           # Red & Black theme, animations & top-right heart HUD
│   └── app.js                               # Client telemetry, charts, batch CSV & history logic
├── requirements.txt                         # Pinned production Python dependencies
├── vercel.json                              # Vercel FastAPI function & asset packaging config
├── .python-version                          # Python 3.12 runtime pin
├── .vercelignore                            # Excludes local venvs and scratch files
├── app_gradio_backup.py                     # Original Phase 7 Gradio prototype (backup)
└── README.txt                               # Original Phase 7 notes
```

---

## Run Locally

```bash
pip install -r requirements.txt
python app.py
```

Open **http://127.0.0.1:7860** in your browser.

## Deploy to Vercel

```bash
vercel --prod
```
