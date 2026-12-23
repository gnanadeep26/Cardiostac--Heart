const DEFAULTS = {
  age: 50,
  sex: 1,
  cp: 2,
  trestbps: 125,
  chol: 240,
  fbs: 0,
  restecg: 0,
  thalach: 150,
  exang: 0,
  oldpeak: 1.0,
  slope: 2,
  ca: 0,
  thal: 3,
};

const PRESETS = {
  healthy: {
    age: 42, sex: 0, cp: 2, trestbps: 114, chol: 188, fbs: 0,
    restecg: 0, thalach: 174, exang: 0, oldpeak: 0.0, slope: 1, ca: 0, thal: 3,
  },
  borderline: {
    age: 55, sex: 1, cp: 3, trestbps: 142, chol: 258, fbs: 1,
    restecg: 1, thalach: 142, exang: 0, oldpeak: 1.3, slope: 2, ca: 1, thal: 3,
  },
  highrisk: {
    age: 63, sex: 1, cp: 4, trestbps: 160, chol: 310, fbs: 1,
    restecg: 2, thalach: 118, exang: 1, oldpeak: 2.8, slope: 3, ca: 2, thal: 7,
  },
  athletic: {
    age: 38, sex: 1, cp: 3, trestbps: 116, chol: 196, fbs: 0,
    restecg: 0, thalach: 188, exang: 0, oldpeak: 0.1, slope: 1, ca: 0, thal: 3,
  },
};

const state = { ...DEFAULTS };
let lastPrediction = null;
let lastBatchResult = null;
let hudSyncMode = "risk"; // "risk" | "thalach"
let debounceTimer = null;
let selectedHistoryIds = [];

const SLIDER_FIELDS = ["age", "trestbps", "chol", "thalach", "oldpeak"];
const PILL_FIELDS = ["sex", "cp", "fbs", "restecg", "exang", "slope", "ca", "thal"];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function init() {
  bindTabs();
  bindSliders();
  bindPills();
  bindPresets();
  bindThemeToggle();
  bindHeartHudToggle();
  bindActions();
  bindSweepTab();
  bindBatchTab();
  loadArchitectureInfo();
  pollShareUrl();
  renderHistory();
  syncControlsFromState();
  runPrediction(false);
}

/* ==================== NAVIGATION TABS ==================== */
function bindTabs() {
  $$(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      $$(".nav-tab").forEach((b) => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      $$(".tab-panel").forEach((panel) => {
        panel.classList.toggle("active", panel.id === `tab-${target}`);
      });
      if (target === "sweep") {
        runSweep();
      }
    });
  });
}

/* ==================== INPUT CONTROLS ==================== */
function bindSliders() {
  SLIDER_FIELDS.forEach((field) => {
    const el = $(`#in-${field}`);
    el.addEventListener("input", () => {
      state[field] = field === "oldpeak" ? parseFloat(el.value) : parseInt(el.value, 10);
      updateSliderVisual(field);
      updateClinicalMicroTags();
      scheduleAutoPredict();
    });
  });
}

function bindPills() {
  PILL_FIELDS.forEach((field) => {
    const group = $(`.pill-group[data-field="${field}"]`);
    if (!group) return;
    group.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state[field] = parseInt(btn.dataset.val, 10);
        group.querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
        scheduleAutoPredict();
      });
    });
  });
}

function bindPresets() {
  $$(".preset-chip[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.preset;
      Object.assign(state, PRESETS[key]);
      $$(".preset-chip[data-preset]").forEach((b) => b.classList.toggle("active-preset", b === btn));
      syncControlsFromState();
      runPrediction(true);
    });
  });

  $("#btnReset").addEventListener("click", () => {
    Object.assign(state, DEFAULTS);
    $$(".preset-chip[data-preset]").forEach((b) => b.classList.remove("active-preset"));
    syncControlsFromState();
    runPrediction(false);
  });

  $("#btnRandomize").addEventListener("click", () => {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    state.age = randInt(32, 74);
    state.sex = pick([0, 1]);
    state.cp = pick([1, 2, 3, 4]);
    state.trestbps = randInt(104, 178);
    state.chol = randInt(165, 345);
    state.fbs = pick([0, 0, 1]);
    state.restecg = pick([0, 1, 2]);
    state.thalach = randInt(105, 192);
    state.exang = pick([0, 1]);
    state.oldpeak = Math.round(Math.random() * 38) / 10;
    state.slope = pick([1, 2, 3]);
    state.ca = pick([0, 0, 1, 2, 3]);
    state.thal = pick([3, 3, 6, 7]);
    $$(".preset-chip[data-preset]").forEach((b) => b.classList.remove("active-preset"));
    syncControlsFromState();
    runPrediction(true);
  });
}

function syncControlsFromState() {
  SLIDER_FIELDS.forEach((field) => {
    const el = $(`#in-${field}`);
    el.value = state[field];
    updateSliderVisual(field);
  });

  PILL_FIELDS.forEach((field) => {
    const group = $(`.pill-group[data-field="${field}"]`);
    if (!group) return;
    group.querySelectorAll(".pill-btn").forEach((b) => {
      b.classList.toggle("active", parseInt(b.dataset.val, 10) === state[field]);
    });
  });

  updateClinicalMicroTags();
}

function updateSliderVisual(field) {
  const el = $(`#in-${field}`);
  const min = parseFloat(el.min);
  const max = parseFloat(el.max);
  const val = parseFloat(el.value);
  const pct = ((val - min) / (max - min)) * 100;
  el.style.setProperty("--fill-pct", `${pct}%`);

  const badge = $(`#val-${field}`);
  if (field === "age") badge.textContent = `${val} yrs`;
  else if (field === "trestbps") badge.textContent = `${val} mm Hg`;
  else if (field === "chol") badge.textContent = `${val} mg/dl`;
  else if (field === "thalach") badge.textContent = `${val} bpm`;
  else if (field === "oldpeak") badge.textContent = `${val.toFixed(1)} mm`;
}

function updateClinicalMicroTags() {
  const bp = state.trestbps;
  const bpCat = bp < 120 ? "Normal" : bp < 130 ? "Elevated" : bp < 140 ? "Stage 1" : "Stage 2";
  $("#tag-bp").textContent = bpCat;
  $("#miniBpCat").textContent = bpCat;

  const chol = state.chol;
  $("#tag-chol").textContent = chol < 200 ? "Desirable" : chol < 240 ? "Borderline" : "High";

  const predMax = Math.max(220 - state.age, 100);
  const pctMax = ((state.thalach / predMax) * 100).toFixed(1);
  $("#tag-hr").textContent = `${Math.round(pctMax)}% pred max`;
  $("#miniMaxHr").textContent = `${predMax} bpm`;
  $("#miniHrPct").textContent = `${pctMax}%`;

  if (hudSyncMode === "thalach") {
    updateHeartHud(state.thalach, lastPrediction?.risk_tone || "crimson");
  }
}

function scheduleAutoPredict() {
  if (!$("#liveAutoPredict").checked) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runPrediction(false), 140);
}

/* ==================== HEART HUD & THEME ==================== */
function bindHeartHudToggle() {
  $("#heartHud").addEventListener("click", () => {
    hudSyncMode = hudSyncMode === "risk" ? "thalach" : "risk";
    const tone = lastPrediction?.risk_tone || "crimson";
    const bpm =
      hudSyncMode === "thalach"
        ? state.thalach
        : Math.round(64 + ((lastPrediction?.probability || 25) / 100) * 44);
    updateHeartHud(bpm, tone);
  });
}

function updateHeartHud(bpm, tone) {
  const clamped = Math.max(48, Math.min(190, Math.round(bpm)));
  const beatSec = (60 / clamped).toFixed(3);
  const hud = $("#heartHud");
  hud.dataset.tone = tone || "crimson";
  document.documentElement.style.setProperty("--beat-duration", `${beatSec}s`);
  $("#hudBpm").textContent = clamped;
  $("#hudStateLabel").textContent =
    hudSyncMode === "thalach" ? "MAX HR SYNC" : "LIVE TELEMETRY";
}

function bindThemeToggle() {
  const saved = localStorage.getItem("cardiostack_theme");
  if (saved) document.documentElement.setAttribute("data-theme", saved);

  $("#themeToggle").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("cardiostack_theme", next);
  });
}

/* ==================== PREDICTION ENGINE ==================== */
function bindActions() {
  $("#btnRunPredict").addEventListener("click", () => runPrediction(true));

  $("#btnExportJson").addEventListener("click", () => {
    if (!lastPrediction) return;
    const blob = new Blob([JSON.stringify(lastPrediction, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cardiostack_report_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $("#btnPrintCard").addEventListener("click", () => window.print());
}

async function runPrediction(saveToLog = false) {
  try {
    const res = await fetch("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    lastPrediction = data;
    renderPrediction(data);
    if (saveToLog) {
      appendHistory(data);
    }
  } catch (err) {
    console.error("Prediction error:", err);
  }
}

function renderPrediction(data) {
  // Gauge arc (total arc length ~ 330)
  const pct = Math.max(0, Math.min(100, data.probability));
  const totalLen = 330;
  const offset = totalLen - (pct / 100) * totalLen;
  $("#gaugeFillArc").style.strokeDashoffset = offset.toFixed(1);

  $("#resProbability").textContent = `${data.probability.toFixed(1)}%`;
  $("#resBandTitle").textContent = data.risk_band;
  $("#resConsensus").textContent = data.consensus.label;
  $("#resLabel").textContent = data.label;
  $("#resDisclaimer").textContent = data.disclaimer;

  const banner = $("#resClassificationBanner");
  banner.className = `classification-banner tone-${data.risk_tone}`;

  $("#ecgMonitorStatus").textContent = data.predicted === 1 ? "POSITIVE SIGNAL" : "NEGATIVE SIGNAL";

  // Update top-right pulsating heart HUD
  const bpm =
    hudSyncMode === "thalach"
      ? state.thalach
      : Math.round(64 + (pct / 100) * 44);
  updateHeartHud(bpm, data.risk_tone);

  // Base models
  const bmHost = $("#baseModelsList");
  bmHost.innerHTML = data.base_models
    .map((m) => {
      const color = m.predicted === 1 ? "var(--crimson)" : "var(--emerald)";
      return `
        <div class="base-model-row">
          <div class="bm-meta">
            <span>${m.name}</span>
            <span class="bm-weight">w=${m.meta_weight}</span>
          </div>
          <div class="bm-prob" style="color:${color}">${m.probability.toFixed(1)}%</div>
          <div class="bm-bar-track">
            <div class="bm-bar-fill" style="width:${m.probability}%; background:${color};"></div>
          </div>
        </div>
      `;
    })
    .join("");

  // Local feature sensitivity diverging bars
  const topDrivers = data.feature_impacts.slice(0, 7);
  const maxAbs = Math.max(5, ...topDrivers.map((d) => d.abs_delta));
  $("#featureDriversList").innerHTML = topDrivers
    .map((d) => {
      const isUp = d.delta_pct >= 0;
      const halfPct = Math.min(48, (Math.abs(d.delta_pct) / maxAbs) * 48);
      const leftPct = isUp ? 50 : 50 - halfPct;
      const color = isUp ? "var(--crimson)" : "var(--emerald)";
      const sign = isUp ? "+" : "";
      return `
        <div class="driver-row" title="Current: ${d.current_display} vs Reference: ${d.baseline_display}">
          <div class="driver-name">
            ${d.label}
            <span class="driver-sub">${d.current_display}</span>
          </div>
          <div class="driver-track">
            <span class="driver-center-line"></span>
            <div class="driver-bar" style="left:${leftPct}%; width:${halfPct}%; background:${color};"></div>
          </div>
          <div class="driver-delta" style="color:${color}">${sign}${d.delta_pct.toFixed(1)}%</div>
        </div>
      `;
    })
    .join("");

  // Counterfactual simulations
  const simsHost = $("#whatIfSimsList");
  if (!data.simulations.length) {
    simsHost.innerHTML = `<div class="muted-text">All simulated modifiable baselines are already matched or exceeded.</div>`;
  } else {
    simsHost.innerHTML = data.simulations
      .map((s) => {
        const isGood = s.delta_pct <= 0;
        const sign = s.delta_pct > 0 ? "+" : "";
        return `
          <div class="sim-item">
            <span>${s.description}</span>
            <span class="sim-delta ${isGood ? "good" : "warn"}">${s.new_probability.toFixed(1)}% (${sign}${s.delta_pct.toFixed(1)}%)</span>
          </div>
        `;
      })
      .join("");
  }
}

/* ==================== TAB 2: WHAT-IF SWEEPER ==================== */
function bindSweepTab() {
  $("#btnRunSweep").addEventListener("click", runSweep);
  $("#sweepFeatureSelect").addEventListener("change", runSweep);
}

async function runSweep() {
  const feature = $("#sweepFeatureSelect").value;
  try {
    const res = await fetch("/api/sweep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ patient: state, feature, steps: 28 }),
    });
    if (!res.ok) return;
    const data = await res.json();
    renderSweepChart(data);
  } catch (err) {
    console.error("Sweep error:", err);
  }
}

function renderSweepChart(data) {
  const svg = $("#sweepChartSvg");
  const W = 840;
  const H = 340;
  const pad = { top: 26, right: 28, bottom: 44, left: 56 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xs = data.points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const xPos = (x) => pad.left + ((x - minX) / (maxX - minX || 1)) * plotW;
  const yPos = (y) => pad.top + plotH - (y / 100) * plotH;

  let html = "";
  // Grid & Y labels
  [0, 25, 50, 75, 100].forEach((yVal) => {
    const y = yPos(yVal);
    const isThresh = yVal === 50;
    html += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="${isThresh ? "rgba(255,255,255,0.35)" : "rgba(148,163,184,0.16)"}" stroke-dasharray="${isThresh ? "6 4" : "none"}" />`;
    html += `<text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" fill="#94a3b8" font-size="11" font-family="JetBrains Mono">${yVal}%</text>`;
  });

  // Base model curves
  const modelColors = {
    "Logistic Regression": "#fb7185",
    "SVM (RBF)": "#e5e5e5",
    "Random Forest": "#f97316",
    "Extra Trees": "#f59e0b",
  };

  Object.entries(data.base_series).forEach(([name, probs]) => {
    const d = probs
      .map((p, i) => `${i === 0 ? "M" : "L"}${xPos(xs[i]).toFixed(1)},${yPos(p).toFixed(1)}`)
      .join(" ");
    html += `<path d="${d}" fill="none" stroke="${modelColors[name] || "#71717a"}" stroke-width="1.8" opacity="0.72" />`;
  });

  // Stacking ensemble main curve
  const mainPath = data.points
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xPos(pt.x).toFixed(1)},${yPos(pt.probability).toFixed(1)}`)
    .join(" ");
  html += `<path d="${mainPath}" fill="none" stroke="#ff1e42" stroke-width="3.4" stroke-linecap="round" />`;

  // Current patient vertical marker
  const curX = xPos(data.current_value);
  const nearestPt = data.points.reduce((best, p) =>
    Math.abs(p.x - data.current_value) < Math.abs(best.x - data.current_value) ? p : best
  );
  const curY = yPos(nearestPt.probability);
  html += `<line x1="${curX}" y1="${pad.top}" x2="${curX}" y2="${pad.top + plotH}" stroke="#ffffff" stroke-dasharray="3 3" opacity="0.6" />`;
  html += `<circle cx="${curX}" cy="${curY}" r="6" fill="#ff1e42" stroke="#ffffff" stroke-width="2.2" />`;
  html += `<text x="${Math.min(W - 95, Math.max(pad.left + 10, curX + 10))}" y="${Math.max(pad.top + 14, curY - 10)}" fill="#f8fafc" font-size="11" font-weight="700" font-family="JetBrains Mono">Current (${data.current_value}${data.unit ? " " + data.unit : ""}: ${nearestPt.probability.toFixed(1)}%)</text>`;

  // X Axis ticks
  const tickCount = 5;
  for (let i = 0; i <= tickCount; i++) {
    const xv = minX + ((maxX - minX) * i) / tickCount;
    const label = data.feature === "oldpeak" ? xv.toFixed(1) : Math.round(xv);
    html += `<text x="${xPos(xv)}" y="${H - 14}" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="JetBrains Mono">${label}</text>`;
  }

  svg.innerHTML = html;
}

/* ==================== TAB 3: BATCH COHORT ==================== */
function bindBatchTab() {
  const dropzone = $("#csvDropzone");
  const fileInput = $("#csvFileInput");

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) uploadBatchFile(fileInput.files[0]);
  });

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length) uploadBatchFile(e.dataTransfer.files[0]);
  });

  $("#btnLoadSampleCohort").addEventListener("click", async () => {
    const res = await fetch("/api/sample-cohort");
    const csvText = await res.text();
    const blob = new Blob([csvText], { type: "text/csv" });
    const file = new File([blob], "sample_cleveland_cohort.csv", { type: "text/csv" });
    await uploadBatchFile(file);
  });

  $("#btnDownloadBatchCsv").addEventListener("click", () => {
    if (!lastBatchResult) return;
    const cols = ["row_index", "age", "sex", "cp", "trestbps", "chol", "thalach", "oldpeak", "ca", "thal", "consensus_votes", "probability", "predicted", "risk_band"];
    const lines = [cols.join(",")];
    lastBatchResult.rows.forEach((r) => {
      const vals = [
        r.row_index,
        r.inputs.age,
        r.inputs.sex,
        r.inputs.cp,
        r.inputs.trestbps,
        r.inputs.chol,
        r.inputs.thalach,
        r.inputs.oldpeak,
        r.inputs.ca,
        r.inputs.thal,
        r.consensus_votes,
        r.probability,
        r.predicted,
        `"${r.risk_band}"`,
      ];
      lines.push(vals.join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cardiostack_cohort_predictions.csv";
    a.click();
    URL.revokeObjectURL(url);
  });
}

async function uploadBatchFile(file) {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/batch", { method: "POST", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Upload failed" }));
    alert(err.detail || "Batch scoring failed");
    return;
  }
  const data = await res.json();
  lastBatchResult = data;
  $("#batchKpis").hidden = false;
  $("#batchTableWrap").hidden = false;
  $("#btnDownloadBatchCsv").disabled = false;

  $("#kpiTotal").textContent = data.total;
  $("#kpiPos").textContent = data.positive_count;
  $("#kpiRate").textContent = `${data.positive_rate}%`;
  $("#kpiMean").textContent = `${data.mean_probability}%`;

  $("#batchTableBody").innerHTML = data.rows
    .map(
      (r) => `
      <tr>
        <td class="mono">${r.row_index}</td>
        <td>${r.inputs.age}y / ${r.inputs.sex === 1 ? "M" : "F"}</td>
        <td class="mono">cp=${r.inputs.cp}</td>
        <td>${r.inputs.trestbps} / ${r.inputs.chol}</td>
        <td class="mono">${r.inputs.thalach} bpm</td>
        <td class="mono">${r.inputs.oldpeak}</td>
        <td class="mono">${r.inputs.ca}v · thal ${r.inputs.thal}</td>
        <td class="mono">${r.consensus_votes}</td>
        <td class="mono"><strong>${r.probability.toFixed(1)}%</strong></td>
        <td><span class="band-pill band-${r.risk_tone}">${r.risk_band}</span></td>
      </tr>
    `
    )
    .join("");
}

/* ==================== TAB 4: HISTORY & ARCHITECTURE ==================== */
function getHistory() {
  try {
    return JSON.parse(localStorage.getItem("cardiostack_history") || "[]");
  } catch {
    return [];
  }
}

function appendHistory(pred) {
  const list = getHistory();
  list.unshift({
    id: Date.now(),
    timestamp: new Date().toLocaleTimeString(),
    probability: pred.probability,
    risk_band: pred.risk_band,
    risk_tone: pred.risk_tone,
    consensus: pred.consensus.label,
    inputs: pred.inputs,
  });
  localStorage.setItem("cardiostack_history", JSON.stringify(list.slice(0, 20)));
  renderHistory();
}

function renderHistory() {
  const list = getHistory();
  const host = $("#historyList");
  if (!list.length) {
    host.innerHTML = `<div class="muted-text">No runs logged yet. Click "Run Ensemble Analysis &amp; Log" on the Predictor tab to record runs.</div>`;
    $("#compareDiffBox").hidden = true;
    return;
  }
  host.innerHTML = list
    .map(
      (item) => `
      <div class="history-item ${selectedHistoryIds.includes(item.id) ? "selected" : ""}" data-id="${item.id}">
        <div>
          <strong>${item.inputs.age}y ${item.inputs.sex === 1 ? "Male" : "Female"}</strong>
          <span class="muted-text"> · BP ${item.inputs.trestbps} · Chol ${item.inputs.chol} · MaxHR ${item.inputs.thalach}</span>
          <div class="muted-text" style="font-size:0.73rem;">${item.timestamp} · ${item.consensus}</div>
        </div>
        <span class="band-pill band-${item.risk_tone}">${item.probability.toFixed(1)}%</span>
      </div>
    `
    )
    .join("");

  host.querySelectorAll(".history-item").forEach((el) => {
    el.addEventListener("click", () => {
      const id = parseInt(el.dataset.id, 10);
      if (selectedHistoryIds.includes(id)) {
        selectedHistoryIds = selectedHistoryIds.filter((x) => x !== id);
      } else {
        selectedHistoryIds = [...selectedHistoryIds.slice(-1), id];
      }
      renderHistory();
      renderCompareDiff(list);
    });
  });

  $("#btnClearHistory").onclick = () => {
    localStorage.removeItem("cardiostack_history");
    selectedHistoryIds = [];
    renderHistory();
  };
}

function renderCompareDiff(list) {
  const box = $("#compareDiffBox");
  if (selectedHistoryIds.length < 2) {
    box.hidden = true;
    return;
  }
  const a = list.find((x) => x.id === selectedHistoryIds[0]);
  const b = list.find((x) => x.id === selectedHistoryIds[1]);
  if (!a || !b) {
    box.hidden = true;
    return;
  }
  const delta = (b.probability - a.probability).toFixed(1);
  const changed = Object.keys(a.inputs).filter((k) => a.inputs[k] !== b.inputs[k]);
  box.hidden = false;
  box.innerHTML = `
    <strong>Comparison (${a.timestamp} &rarr; ${b.timestamp}):</strong>
    <div style="margin:6px 0;">
      Probability shift: <span class="mono"><strong>${a.probability.toFixed(1)}%</strong> &rarr; <strong>${b.probability.toFixed(1)}%</strong> (${delta >= 0 ? "+" : ""}${delta}%)</span>
    </div>
    <div class="muted-text">
      Changed features (${changed.length}): ${changed.map((k) => `<code>${k}: ${a.inputs[k]} &rarr; ${b.inputs[k]}</code>`).join(", ") || "None"}
    </div>
  `;
}

async function loadArchitectureInfo() {
  try {
    const res = await fetch("/api/model-info");
    if (!res.ok) return;
    const info = await res.json();
    $("#archBaseLearners").textContent = info.estimators
      .map((e) => `${e.name} (w=${e.meta_weight})`)
      .join(" · ");
  } catch (err) {
    console.error("Model info error:", err);
  }
}

async function pollShareUrl(attempts = 0) {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return;
    const data = await res.json();
    const btn = $("#btnCopyShare");
    const link = data.share_url || data.lan_url;
    if (data.share_url) {
      btn.hidden = false;
      btn.title = `Copy Public Share Link: ${data.share_url}`;
      btn.onclick = async () => {
        await navigator.clipboard.writeText(data.share_url);
        $("#shareBtnLabel").textContent = "Copied!";
        setTimeout(() => { $("#shareBtnLabel").textContent = "Share Link"; }, 1800);
      };
      return;
    }
    if (attempts < 15) {
      setTimeout(() => pollShareUrl(attempts + 1), 1500);
    } else if (link) {
      btn.hidden = false;
      btn.title = `Copy LAN Link: ${link}`;
      $("#shareBtnLabel").textContent = "LAN Link";
      btn.onclick = async () => {
        await navigator.clipboard.writeText(link);
        $("#shareBtnLabel").textContent = "Copied!";
        setTimeout(() => { $("#shareBtnLabel").textContent = "LAN Link"; }, 1800);
      };
    }
  } catch (err) {
    console.error("Share URL poll error:", err);
  }
}

document.addEventListener("DOMContentLoaded", init);
