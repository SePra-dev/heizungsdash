let tipIndex = 0;
let tips = [];
let autoRotate = true;
let chartMode = "verbrauch";
let lastData = null;

const fmt = (n, d = 2) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const eur = n => fmt(n) + " €";

function kpiCard(label, value, sub = "", cls = "") {
  return `<div class="card"><h3>${label}</h3><div class="big ${cls}">${value}</div><div class="small">${sub}</div></div>`;
}

async function load() {
  const d = await (await fetch("/api/dashboard")).json();
  lastData = d;
  tips = d.tipps;
  document.getElementById("subtitle").textContent =
    `Abrechnungszeitraum ${d.abrechnungszeitraum.start} – ${d.abrechnungszeitraum.ende}` +
    ` · Monat ${d.abrechnungszeitraum.monate_vergangen}/12 · Stand ${d.heute}`;

  const z = d.zeitraum, p = d.prognose, a = d.abschlag;
  let html = "";
  html += kpiCard("Verbrauch seit Periodenbeginn", fmt(z.verbrauch_m3, 1) + " m³",
    `${fmt(z.verbrauch_kwh, 0)} kWh · ${eur(z.kosten)} Kosten`);
  html += kpiCard("Letzte Ablesung",
    d.letzte_ablesung ? fmt(d.letzte_ablesung.m3, 1) + " m³" : "–",
    d.letzte_ablesung ? `${d.letzte_ablesung.von} → ${d.letzte_ablesung.bis} · ${fmt(d.letzte_ablesung.kwh_pro_tag, 1)} kWh/Tag · ${eur(d.letzte_ablesung.kosten)}` : "Noch keine zwei Werte");
  html += kpiCard("Prognose Jahresverbrauch", fmt(p.verbrauch_m3, 0) + " m³",
    `${fmt(p.verbrauch_kwh, 0)} kWh` +
    (p.vorjaehrerverbrauch_kwh ? ` · Vorjahr: ${fmt(p.vorjaehrerverbrauch_kwh, 0)} kWh` : ""));
  html += kpiCard("Prognose Jahreskosten", eur(p.jahreskosten),
    `erwartete Zahlungen: ${eur(p.erwartete_zahlungen)}`);
  const saldo = p.vorauszahlung_saldo;
  html += kpiCard("Erwarteter Saldo", eur(Math.abs(saldo)),
    saldo >= 0 ? "voraussichtliche Gutschrift 🎉" : "voraussichtliche Nachzahlung ⚠️",
    saldo >= 0 ? "pos" : "neg");
  const diff = a.differenz;
  html += kpiCard("Empfohlener Abschlag", eur(a.empfehlung),
    diff > 0.5 ? `aktuell ${eur(a.aktuell)} → +${eur(diff)} anpassen` :
    diff < -0.5 ? `aktuell ${eur(a.aktuell)} → ${eur(diff)} senken möglich` :
    `aktuell ${eur(a.aktuell)} – passt gut 👍`,
    diff > 0.5 ? "neg" : diff < -0.5 ? "pos" : "pos");
  document.getElementById("kpi").innerHTML = html;

  const s = d.einstellungen;
  document.getElementById("s-arbeitspreis").value = s.arbeitspreis;
  document.getElementById("s-grundpreis").value = s.grundpreis;
  document.getElementById("s-bonus").value = s.bonus;
  document.getElementById("s-bonus_anrechnung").value = s.bonus_anrechnung;
  document.getElementById("s-abschlag").value = s.abschlag;
  document.getElementById("s-brennwert").value = s.brennwert;
  document.getElementById("s-zustandszahl").value = s.zustandszahl;
  document.getElementById("s-billing_start").value = s.billing_start;
  document.getElementById("s-vorjaehrerverbrauch").value = s.vorjaehrerverbrauch;

  const tbody = document.querySelector("#readings-table tbody");
  tbody.innerHTML = "";
  d.ablesungen.forEach((r, i) => {
    const prev = i > 0 ? d.ablesungen[i - 1].value : null;
    const delta = prev !== null ? fmt(r.value - prev, 1) : "–";
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${r.date}</td><td>${fmt(r.value, 1)}</td><td>${delta}</td>
      <td><button class="ghost" style="margin:0;width:auto;padding:4px 10px" onclick="delReading('${r.date}')">löschen</button></td>`;
    tbody.prepend(tr);
  });

  tipIndex = d.tipps.indexOf(d.tipp_des_tages);
  renderTip();
  renderChart();
}

const DAY = 86400000;
const parseDate = s => new Date(s + "T00:00:00");

function renderChart() {
  const svg = document.getElementById("chart");
  const note = document.getElementById("chart-note");
  const readings = (lastData?.ablesungen) || [];
  if (readings.length < 2) {
    svg.innerHTML = "";
    note.textContent = "Für den Verlauf werden mindestens zwei Ablesungen benötigt.";
    return;
  }
  const W = 900, H = 260, padL = 70, padR = 20, padT = 16, padB = 34;
  const plotW = W - padL - padR, plotH = H - padT - padB;

  const pts = readings.map(r => ({ t: parseDate(r.date).getTime(), v: r.value, date: r.date }));
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const x = t => t1 === t0 ? padL + plotW / 2 : padL + (t - t0) / (t1 - t0) * plotW;

  let series, yMax, yLabel, bars = false;
  if (chartMode === "verbrauch") {
    series = [];
    for (let i = 1; i < pts.length; i++) {
      const days = Math.max(1, Math.round((pts[i].t - pts[i - 1].t) / DAY));
      series.push({ t: pts[i].t, v: (pts[i].v - pts[i - 1].v) / days, date: pts[i].date, days, total: pts[i].v - pts[i - 1].v });
    }
    bars = true;
    yLabel = "m³/Tag";
  } else {
    series = pts.map(p => ({ ...p }));
    yLabel = "m³";
  }
  yMax = Math.max(...series.map(s => s.v), 0.001);
  const niceMax = niceCeil(yMax);
  const y = v => padT + plotH - v / niceMax * plotH;

  const gridLines = [];
  for (let i = 0; i <= 4; i++) {
    const val = niceMax * i / 4;
    const yy = y(val);
    gridLines.push(`<line class="chart-grid" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>
      <text class="chart-label" x="${padL - 8}" y="${yy + 4}" text-anchor="end">${fmt(val, val < 10 ? 1 : 0)}</text>`);
  }

  let body = "";
  if (bars) {
    const bw = Math.min(60, Math.max(6, plotW / series.length * 0.6));
    series.forEach(s => {
      const yy = y(s.v);
      body += `<rect class="bar-rect" x="${x(s.t) - bw / 2}" y="${yy}" width="${bw}" height="${padT + plotH - yy}" rx="2">
        <title>${s.date}: ${fmt(s.total, 1)} m³ in ${s.days} Tagen (Ø ${fmt(s.v, 2)} m³/Tag)</title></rect>`;
    });
  } else {
    const path = series.map((s, i) => `${i ? "L" : "M"}${x(s.t)},${y(s.v)}`).join(" ");
    body += `<path class="line-path" d="${path}"/>`;
    series.forEach(s => {
      body += `<circle class="dot" cx="${x(s.t)}" cy="${y(s.v)}" r="3.5"><title>${s.date}: ${fmt(s.v, 1)} m³</title></circle>`;
    });
  }

  const dateFmt = t => new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "2-digit" });
  const ticks = [];
  const nTicks = Math.min(6, series.length);
  for (let i = 0; i < nTicks; i++) {
    const idx = Math.round(i * (series.length - 1) / (nTicks - 1));
    ticks.push(`<text class="chart-label" x="${x(series[idx].t)}" y="${H - 10}" text-anchor="middle">${dateFmt(series[idx].t)}</text>`);
  }

  svg.innerHTML = gridLines.join("") + ticks.join("") + body;
  note.textContent = bars
    ? `Durchschnittlicher Tagesverbrauch je Ablesintervall (${yLabel}) – Maus über die Balken zeigt Details.`
    : `Zählerstand-Verlauf (${yLabel}) – Maus über die Punkte zeigt Details.`;
}

function niceCeil(v) {
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

document.querySelectorAll(".chart-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    chartMode = btn.dataset.mode;
    document.querySelectorAll(".chart-btn").forEach(b => b.classList.toggle("active", b === btn));
    renderChart();
  });
});

function renderTip() {
  const t = tips[tipIndex];
  document.getElementById("tip").innerHTML =
    `<span class="kat">${t.kategorie}</span>
     <h4>${t.titel}</h4>
     <p>${t.text}</p>
     <div class="sav">Einsparpotenzial: ${t.einsparung}</div>`;
  document.getElementById("tip-count").textContent =
    `Tipp ${tipIndex + 1} / ${tips.length}`;
}

document.addEventListener("keydown", e => {
  if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
    if (document.activeElement.tagName === "INPUT" || document.activeElement.tagName === "SELECT") return;
    autoRotate = false;
    tipIndex = (tipIndex + (e.key === "ArrowRight" ? 1 : -1) + tips.length) % tips.length;
    renderTip();
  }
});

document.getElementById("form-settings").addEventListener("submit", async e => {
  e.preventDefault();
  const body = {
    arbeitspreis: +document.getElementById("s-arbeitspreis").value,
    grundpreis: +document.getElementById("s-grundpreis").value,
    bonus: +document.getElementById("s-bonus").value,
    bonus_anrechnung: document.getElementById("s-bonus_anrechnung").value,
    abschlag: +document.getElementById("s-abschlag").value,
    brennwert: +document.getElementById("s-brennwert").value,
    zustandszahl: +document.getElementById("s-zustandszahl").value,
    billing_start: document.getElementById("s-billing_start").value,
    vorjaehrerverbrauch: +document.getElementById("s-vorjaehrerverbrauch").value || 0,
  };
  await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  load();
});

document.getElementById("form-reading").addEventListener("submit", async e => {
  e.preventDefault();
  const body = {
    date: document.getElementById("r-date").value,
    value: +document.getElementById("r-value").value,
  };
  if (!body.date) return;
  await fetch("/api/readings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  load();
});

async function delReading(date) {
  await fetch("/api/readings/" + date, { method: "DELETE" });
  load();
}

document.getElementById("r-date").valueAsDate = new Date();
load();
setInterval(load, 60000);
