from __future__ import annotations

import csv
import io
import os
import secrets
import socket
import threading
import time
import warnings
from pathlib import Path
from typing import Any, Literal

import joblib
import numpy as np
import uvicorn
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import HTMLResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

warnings.filterwarnings("ignore", message="X does not have valid feature names")

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "heart_disease_stacking_pipeline.joblib"
STATIC_DIR = BASE_DIR / "static"
TEMPLATES_DIR = BASE_DIR / "templates"

model = joblib.load(MODEL_PATH)

FEATURES = [
    "age", "sex", "cp", "trestbps", "chol", "fbs", "restecg",
    "thalach", "exang", "oldpeak", "slope", "ca", "thal"
]

HEALTHY_BASELINE: dict[str, float | int] = {
    "age": 45,
    "sex": 0,
    "cp": 2,
    "trestbps": 118,
    "chol": 195,
    "fbs": 0,
    "restecg": 0,
    "thalach": 168,
    "exang": 0,
    "oldpeak": 0.2,
    "slope": 1,
    "ca": 0,
    "thal": 3,
}

FEATURE_META: dict[str, dict[str, Any]] = {
    "age": {"label": "Age", "unit": "yrs", "min": 18, "max": 100, "step": 1},
    "sex": {"label": "Sex Code", "unit": "", "labels": {0: "Female (0)", 1: "Male (1)"}},
    "cp": {
        "label": "Chest Pain Type",
        "unit": "",
        "labels": {
            1: "Typical Angina (1)",
            2: "Atypical Angina (2)",
            3: "Non-Anginal Pain (3)",
            4: "Asymptomatic (4)",
        },
    },
    "trestbps": {"label": "Resting BP", "unit": "mm Hg", "min": 80, "max": 220, "step": 1},
    "chol": {"label": "Serum Cholesterol", "unit": "mg/dl", "min": 100, "max": 600, "step": 1},
    "fbs": {"label": "Fasting Blood Sugar > 120", "unit": "", "labels": {0: "False (0)", 1: "True (1)"}},
    "restecg": {
        "label": "Resting ECG",
        "unit": "",
        "labels": {0: "Normal (0)", 1: "ST-T Abnormality (1)", 2: "LV Hypertrophy (2)"},
    },
    "thalach": {"label": "Max Heart Rate", "unit": "bpm", "min": 60, "max": 230, "step": 1},
    "exang": {"label": "Exercise Angina", "unit": "", "labels": {0: "No (0)", 1: "Yes (1)"}},
    "oldpeak": {"label": "ST Depression (Oldpeak)", "unit": "mm", "min": 0.0, "max": 7.0, "step": 0.1},
    "slope": {
        "label": "ST Slope",
        "unit": "",
        "labels": {1: "Upsloping (1)", 2: "Flat (2)", 3: "Downsloping (3)"},
    },
    "ca": {
        "label": "Major Vessels (ca)",
        "unit": "",
        "labels": {0: "0 vessels", 1: "1 vessel", 2: "2 vessels", 3: "3 vessels"},
    },
    "thal": {
        "label": "Thalassemia Code",
        "unit": "",
        "labels": {3: "Normal (3)", 6: "Fixed Defect (6)", 7: "Reversible Defect (7)"},
    },
}

DISCLAIMER = (
    "This is an educational research prototype using the UCI Cleveland dataset. "
    "It is not a diagnosis, does not estimate an individual's clinical risk reliably, "
    "and must not be used to make treatment or emergency-care decisions. "
    "Consult a qualified healthcare professional for medical concerns."
)


class PatientInput(BaseModel):
    age: int = Field(50, ge=18, le=100)
    sex: Literal[0, 1] = 1
    cp: Literal[1, 2, 3, 4] = 2
    trestbps: int = Field(125, ge=80, le=220)
    chol: int = Field(240, ge=100, le=600)
    fbs: Literal[0, 1] = 0
    restecg: Literal[0, 1, 2] = 0
    thalach: int = Field(150, ge=60, le=230)
    exang: Literal[0, 1] = 0
    oldpeak: float = Field(1.0, ge=0.0, le=7.0)
    slope: Literal[1, 2, 3] = 2
    ca: Literal[0, 1, 2, 3] = 0
    thal: Literal[3, 6, 7] = 3


class SweepRequest(BaseModel):
    patient: PatientInput
    feature: Literal["age", "trestbps", "chol", "thalach", "oldpeak"] = "thalach"
    steps: int = Field(25, ge=10, le=60)


def _format_value(feature: str, val: float | int) -> str:
    meta = FEATURE_META[feature]
    if "labels" in meta:
        return meta["labels"].get(int(val), str(val))
    unit = f" {meta['unit']}" if meta.get("unit") else ""
    if feature == "oldpeak":
        return f"{float(val):.1f}{unit}"
    return f"{int(round(val))}{unit}"


def _classify_band(prob: float) -> dict[str, str]:
    if prob < 0.25:
        return {"band": "Low Signal", "tone": "emerald"}
    if prob < 0.50:
        return {"band": "Borderline Signal", "tone": "amber"}
    if prob < 0.75:
        return {"band": "Elevated Signal", "tone": "orange"}
    return {"band": "High Signal", "tone": "crimson"}


def _rows_to_matrix(rows: list[dict[str, float | int]]) -> np.ndarray:
    return np.array([[float(r[col]) for col in FEATURES] for r in rows], dtype=float)


def _evaluate_patient_dict(data: dict[str, float | int]) -> dict[str, Any]:
    row = _rows_to_matrix([data])
    probability = float(model.predict_proba(row)[0, 1])
    predicted = int(probability >= 0.5)
    label = (
        "Positive model output (disease present class)"
        if predicted
        else "Negative model output (no disease class)"
    )

    meta_coefs = getattr(model.final_estimator_, "coef_", [[1.0] * len(model.named_estimators_)])[0]
    base_models = []
    positive_votes = 0
    for idx, (name, est) in enumerate(model.named_estimators_.items()):
        p = float(est.predict_proba(row)[0, 1])
        pred_i = int(p >= 0.5)
        positive_votes += pred_i
        base_models.append({
            "name": name,
            "model_type": type(est.named_steps["model"]).__name__,
            "probability": round(p * 100, 2),
            "predicted": pred_i,
            "meta_weight": round(float(meta_coefs[idx]), 3),
        })

    total_models = len(base_models)
    agree_count = positive_votes if predicted == 1 else (total_models - positive_votes)
    consensus_label = (
        f"Unanimous ({agree_count}/{total_models})"
        if agree_count == total_models
        else f"Majority ({agree_count}/{total_models})"
        if agree_count > total_models / 2
        else f"Split ({agree_count}/{total_models})"
    )

    # Local leave-one-to-baseline sensitivity across all 13 features (batch vectorized)
    counterfactual_rows = []
    for feat in FEATURES:
        cf = dict(data)
        cf[feat] = HEALTHY_BASELINE[feat]
        counterfactual_rows.append(cf)
    cf_matrix = _rows_to_matrix(counterfactual_rows)
    cf_probs = model.predict_proba(cf_matrix)[:, 1]

    feature_impacts = []
    for i, feat in enumerate(FEATURES):
        delta_pct = (probability - float(cf_probs[i])) * 100.0
        feature_impacts.append({
            "feature": feat,
            "label": FEATURE_META[feat]["label"],
            "current_display": _format_value(feat, data[feat]),
            "baseline_display": _format_value(feat, HEALTHY_BASELINE[feat]),
            "delta_pct": round(delta_pct, 2),
            "abs_delta": round(abs(delta_pct), 2),
        })
    feature_impacts.sort(key=lambda x: x["abs_delta"], reverse=True)

    # Modifiable sensitivity simulations
    simulations = []
    sim_candidates = [
        ("trestbps", 118, "Resting BP lowered to 118 mm Hg"),
        ("chol", 195, "Serum cholesterol at 195 mg/dl"),
        ("thalach", max(int(data["thalach"]), 168), "Peak heart rate capacity at 168 bpm"),
        ("oldpeak", 0.2, "ST depression reduced to 0.2 mm"),
        ("fbs", 0, "Fasting blood sugar normalized (<= 120 mg/dl)"),
        ("exang", 0, "No exercise-induced angina"),
    ]
    sim_rows = []
    valid_sims = []
    for feat, target, desc in sim_candidates:
        if float(data[feat]) != float(target):
            s = dict(data)
            s[feat] = target
            sim_rows.append(s)
            valid_sims.append((feat, target, desc))
    if sim_rows:
        sim_probs = model.predict_proba(_rows_to_matrix(sim_rows))[:, 1]
        for (feat, target, desc), sp in zip(valid_sims, sim_probs):
            diff = (float(sp) - probability) * 100.0
            simulations.append({
                "feature": feat,
                "description": desc,
                "new_probability": round(float(sp) * 100.0, 1),
                "delta_pct": round(diff, 1),
            })
        simulations.sort(key=lambda x: x["delta_pct"])

    age_pred_max = max(220 - int(data["age"]), 100)
    hr_pct_max = round((float(data["thalach"]) / age_pred_max) * 100.0, 1)

    bp = int(data["trestbps"])
    bp_status = (
        "Normal" if bp < 120 else "Elevated" if bp < 130 else "Stage 1 Range" if bp < 140 else "Stage 2 Range"
    )
    chol = int(data["chol"])
    chol_status = "Desirable" if chol < 200 else "Borderline High" if chol < 240 else "High"

    band_info = _classify_band(probability)
    return {
        "probability": round(probability * 100.0, 1),
        "probability_raw": probability,
        "predicted": predicted,
        "label": label,
        "risk_band": band_info["band"],
        "risk_tone": band_info["tone"],
        "base_models": base_models,
        "consensus": {
            "positive_votes": positive_votes,
            "total_models": total_models,
            "label": consensus_label,
        },
        "feature_impacts": feature_impacts,
        "simulations": simulations[:4],
        "clinical_indices": {
            "age_predicted_max_hr": age_pred_max,
            "hr_pct_of_max": hr_pct_max,
            "bp_status": bp_status,
            "chol_status": chol_status,
        },
        "disclaimer": DISCLAIMER,
        "inputs": data,
    }


app = FastAPI(title="CardioStack AI — Heart Disease Prediction Prototype")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.state.share_url = None
app.state.share_error = None


def _get_lan_ip() -> str | None:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return None


def _start_share_tunnel(port: int = 7860) -> None:
    # Wait until Uvicorn is listening locally before starting frpc tunnel
    for _ in range(40):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                break
        except OSError:
            time.sleep(0.25)

    try:
        os.chdir(BASE_DIR)
        from gradio.networking import setup_tunnel

        share_url = setup_tunnel(
            local_host="127.0.0.1",
            local_port=port,
            share_token=secrets.token_urlsafe(32),
            share_server_address=None,
            share_server_tls_certificate=None,
        )
        app.state.share_url = share_url
        print(f"\n* Public share URL: {share_url}\n", flush=True)
    except Exception as exc:
        app.state.share_error = str(exc)
        print(f"\n* Share tunnel unavailable: {exc}\n", flush=True)


@app.get("/", response_class=HTMLResponse)
async def index() -> HTMLResponse:
    html_path = TEMPLATES_DIR / "index.html"
    return HTMLResponse(content=html_path.read_text(encoding="utf-8"))


@app.get("/api/health")
async def health() -> dict[str, Any]:
    is_vercel = bool(os.environ.get("VERCEL"))
    lan_ip = None if is_vercel else _get_lan_ip()
    return {
        "status": "ok",
        "model_class": type(model).__name__,
        "estimators": list(model.named_estimators_.keys()),
        "features": FEATURES,
        "share_url": app.state.share_url,
        "share_error": app.state.share_error,
        "lan_url": f"http://{lan_ip}:7860" if lan_ip else None,
    }


@app.get("/api/model-info")
async def model_info() -> dict[str, Any]:
    meta_coefs = getattr(model.final_estimator_, "coef_", [[1.0] * len(model.named_estimators_)])[0]
    estimators = []
    for idx, (name, est) in enumerate(model.named_estimators_.items()):
        steps = [type(s).__name__ for _, s in est.steps]
        estimators.append({
            "name": name,
            "steps": steps,
            "meta_weight": round(float(meta_coefs[idx]), 3),
        })
    return {
        "pipeline_type": type(model).__name__,
        "meta_learner": type(model.final_estimator_).__name__,
        "cv_folds": 5,
        "estimators": estimators,
        "features": FEATURES,
        "feature_meta": FEATURE_META,
        "disclaimer": DISCLAIMER,
    }


@app.post("/api/predict")
async def predict_endpoint(payload: PatientInput) -> dict[str, Any]:
    return _evaluate_patient_dict(payload.model_dump())


@app.post("/api/sweep")
async def sweep_endpoint(req: SweepRequest) -> dict[str, Any]:
    base_data = req.patient.model_dump()
    meta = FEATURE_META[req.feature]
    values = np.linspace(float(meta["min"]), float(meta["max"]), req.steps)
    if req.feature != "oldpeak":
        values = np.unique(np.round(values).astype(int))
    else:
        values = np.round(values, 2)

    rows = []
    for v in values:
        r = dict(base_data)
        r[req.feature] = float(v) if req.feature == "oldpeak" else int(v)
        rows.append(r)

    matrix = _rows_to_matrix(rows)
    stack_probs = model.predict_proba(matrix)[:, 1]
    base_series = {}
    for name, est in model.named_estimators_.items():
        base_series[name] = [round(float(p) * 100.0, 2) for p in est.predict_proba(matrix)[:, 1]]

    return {
        "feature": req.feature,
        "feature_label": meta["label"],
        "unit": meta.get("unit", ""),
        "current_value": float(base_data[req.feature]),
        "points": [
            {"x": float(v), "probability": round(float(p) * 100.0, 2)}
            for v, p in zip(values, stack_probs)
        ],
        "base_series": base_series,
    }


@app.post("/api/batch")
async def batch_endpoint(file: UploadFile = File(...)) -> dict[str, Any]:
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
        fieldnames = reader.fieldnames or []
        raw_rows = list(reader)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV file: {exc}") from exc

    missing = [col for col in FEATURES if col not in fieldnames]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV is missing required Cleveland columns: {', '.join(missing)}",
        )
    if not raw_rows:
        raise HTTPException(status_code=400, detail="CSV file contains no patient rows.")

    parsed_rows: list[dict[str, float | int]] = []
    for row_num, raw_row in enumerate(raw_rows, start=1):
        parsed: dict[str, float | int] = {}
        for col in FEATURES:
            val_str = (raw_row.get(col) or "").strip()
            if not val_str:
                raise HTTPException(
                    status_code=400,
                    detail=f"Empty value in column '{col}' at row {row_num}",
                )
            try:
                num = float(val_str)
            except ValueError as exc:
                raise HTTPException(
                    status_code=400,
                    detail=f"Non-numeric value '{val_str}' in column '{col}' at row {row_num}",
                ) from exc
            parsed[col] = num if col == "oldpeak" else int(round(num))
        parsed_rows.append(parsed)

    matrix = _rows_to_matrix(parsed_rows)
    probs = model.predict_proba(matrix)[:, 1]
    base_probs = {
        name: est.predict_proba(matrix)[:, 1]
        for name, est in model.named_estimators_.items()
    }

    rows_out = []
    pos_count = 0
    for idx, row_dict in enumerate(parsed_rows):
        p = float(probs[idx])
        pred = int(p >= 0.5)
        pos_count += pred
        votes = sum(int(float(base_probs[n][idx]) >= 0.5) for n in base_probs)
        band = _classify_band(p)
        rows_out.append({
            "row_index": idx + 1,
            "probability": round(p * 100.0, 1),
            "predicted": pred,
            "risk_band": band["band"],
            "risk_tone": band["tone"],
            "consensus_votes": f"{votes}/{len(base_probs)}",
            "inputs": row_dict,
        })

    return {
        "total": len(rows_out),
        "positive_count": pos_count,
        "negative_count": len(rows_out) - pos_count,
        "positive_rate": round((pos_count / len(rows_out)) * 100.0, 1) if rows_out else 0.0,
        "mean_probability": round(float(np.mean(probs)) * 100.0, 1) if len(probs) else 0.0,
        "rows": rows_out,
    }


@app.get("/api/sample-cohort", response_class=PlainTextResponse)
async def sample_cohort() -> PlainTextResponse:
    sample_rows = [
        [44, 0, 2, 115, 195, 0, 0, 172, 0, 0.2, 1, 0, 3],
        [58, 1, 4, 150, 278, 1, 2, 128, 1, 2.1, 2, 2, 7],
        [63, 1, 4, 160, 310, 0, 2, 118, 1, 2.8, 3, 2, 7],
        [39, 1, 3, 118, 205, 0, 0, 186, 0, 0.0, 1, 0, 3],
        [54, 0, 2, 134, 246, 0, 1, 152, 0, 1.1, 2, 0, 3],
        [67, 1, 1, 145, 233, 1, 2, 150, 0, 2.3, 3, 0, 6],
        [51, 0, 3, 128, 218, 0, 0, 162, 0, 0.4, 1, 0, 3],
        [60, 1, 4, 140, 293, 0, 2, 170, 0, 1.2, 2, 2, 7],
        [47, 1, 3, 130, 253, 0, 0, 179, 0, 0.0, 1, 0, 3],
        [65, 0, 4, 150, 225, 0, 2, 114, 0, 1.0, 2, 3, 7],
    ]
    lines = [",".join(FEATURES)] + [",".join(map(str, r)) for r in sample_rows]
    return PlainTextResponse(content="\n".join(lines), media_type="text/csv")


if __name__ == "__main__":
    threading.Thread(target=_start_share_tunnel, args=(7860,), daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=7860)
