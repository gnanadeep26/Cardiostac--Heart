# Phase 7 — Heart Disease Prediction Research Prototype

## Run locally
1. Install Python 3.10 or newer.
2. Extract this ZIP.
3. In the extracted folder, run:
   `pip install -r requirements.txt`
4. Run:
   `python app.py`
5. Open the local Gradio URL printed in the terminal.

## Important
- The included model is the fitted stacking pipeline from Phase 6.
- The model expects the 13 Cleveland predictor columns in this exact order/naming:
  age, sex, cp, trestbps, chol, fbs, restecg, thalach, exang, oldpeak, slope, ca, thal.
- Categorical controls use the Cleveland dataset coding.
- This is an educational research prototype only, not a clinical diagnostic device.
- The fitted pipeline was trained on the Cleveland dataset; the cross-validation results are internal validation, not external validation.
