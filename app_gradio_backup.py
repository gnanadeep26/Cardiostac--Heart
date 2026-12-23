import gradio as gr
import pandas as pd
import joblib

MODEL_PATH = "heart_disease_stacking_pipeline.joblib"
model = joblib.load(MODEL_PATH)

FEATURES = [
    "age", "sex", "cp", "trestbps", "chol", "fbs", "restecg",
    "thalach", "exang", "oldpeak", "slope", "ca", "thal"
]

def predict(age, sex, cp, trestbps, chol, fbs, restecg,
            thalach, exang, oldpeak, slope, ca, thal):
    row = pd.DataFrame([{
        "age": age, "sex": sex, "cp": cp, "trestbps": trestbps,
        "chol": chol, "fbs": fbs, "restecg": restecg,
        "thalach": thalach, "exang": exang, "oldpeak": oldpeak,
        "slope": slope, "ca": ca, "thal": thal
    }], columns=FEATURES)
    probability = float(model.predict_proba(row)[0, 1])
    predicted = int(probability >= 0.5)
    label = "Positive model output (disease present class)" if predicted else "Negative model output (no disease class)"
    return label, f"{probability*100:.1f}%", (
        "This is an educational research prototype using the UCI Cleveland dataset. "
        "It is not a diagnosis, does not estimate an individual's clinical risk reliably, "
        "and must not be used to make treatment or emergency-care decisions. "
        "Consult a qualified healthcare professional for medical concerns."
    )

with gr.Blocks(title="Heart Disease Prediction — Research Prototype") as demo:
    gr.Markdown("# Heart Disease Prediction — Research Prototype")
    gr.Markdown("Enter values using the Cleveland dataset's coding scheme. This tool is for research demonstration only.")
    with gr.Row():
        age = gr.Slider(18, 100, value=50, step=1, label="Age (years)")
        sex = gr.Dropdown([( "Female (0)", 0), ("Male (1)", 1)], value=1, label="Sex code")
        cp = gr.Dropdown([("Typical angina (1)",1),("Atypical angina (2)",2),("Non-anginal pain (3)",3),("Asymptomatic (4)",4)], value=2, label="Chest pain type (cp)")
    with gr.Row():
        trestbps = gr.Slider(80, 220, value=125, step=1, label="Resting blood pressure (mm Hg)")
        chol = gr.Slider(100, 600, value=240, step=1, label="Serum cholesterol (mg/dl)")
        fbs = gr.Dropdown([("False (0)",0),("True (1)",1)], value=0, label="Fasting blood sugar > 120 mg/dl")
    with gr.Row():
        restecg = gr.Dropdown([("Normal (0)",0),("ST-T abnormality (1)",1),("LV hypertrophy (2)",2)], value=0, label="Resting ECG (restecg)")
        thalach = gr.Slider(60, 230, value=150, step=1, label="Maximum heart rate achieved")
        exang = gr.Dropdown([("No (0)",0),("Yes (1)",1)], value=0, label="Exercise-induced angina")
    with gr.Row():
        oldpeak = gr.Slider(0, 7, value=1.0, step=0.1, label="ST depression (oldpeak)")
        slope = gr.Dropdown([("Upsloping (1)",1),("Flat (2)",2),("Downsloping (3)",3)], value=2, label="Slope of peak exercise ST segment")
        ca = gr.Dropdown([("0 vessels",0),("1 vessel",1),("2 vessels",2),("3 vessels",3)], value=0, label="Major vessels (ca)")
        thal = gr.Dropdown([("Normal (3)",3),("Fixed defect (6)",6),("Reversible defect (7)",7)], value=3, label="Thal code")
    run = gr.Button("Run research prediction", variant="primary")
    output_label = gr.Textbox(label="Model classification output")
    output_probability = gr.Textbox(label="Model-estimated positive-class probability")
    disclaimer = gr.Textbox(label="Important limitation", lines=3)
    run.click(predict, inputs=[age,sex,cp,trestbps,chol,fbs,restecg,thalach,exang,oldpeak,slope,ca,thal],
              outputs=[output_label,output_probability,disclaimer])

if __name__ == "__main__":
    demo.launch(share=True)
