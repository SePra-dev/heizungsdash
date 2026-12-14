import datetime as dt
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from db import get_db, load_settings, save_settings
from tips import TIPS

app = FastAPI(title="Gas-Abschlag Dashboard")
STATIC = Path(__file__).resolve().parent / "static"
app.mount("/static", StaticFiles(directory=STATIC), name="static")


class SettingsIn(BaseModel):
    arbeitspreis: float
    grundpreis: float
    bonus: float
    bonus_anrechnung: str
    abschlag: float
    brennwert: float
    zustandszahl: float
    billing_start: str
    vorjaehrerverbrauch: float


class ReadingIn(BaseModel):
    date: dt.date
    value: float


def parse_billing_start(s: str, year: int) -> dt.date:
    month, day = (int(x) for x in s.split("-"))
    return dt.date(year, month, day)


def month_diff(a: dt.date, b: dt.date) -> int:
    return (a.year - b.year) * 12 + (a.month - b.month)


def compute_dashboard():
    conn = get_db()
    settings = load_settings(conn)
    readings = [
        {"date": dt.date.fromisoformat(r["date"]), "value": r["value"]}
        for r in conn.execute("SELECT date, value FROM readings ORDER BY date")
    ]
    conn.close()

    num = lambda k: float(settings[k])
    brennwert = num("brennwert")
    zustandszahl = num("zustandszahl")
    arbeitspreis = num("arbeitspreis")
    grundpreis = num("grundpreis")
    bonus = num("bonus")
    abschlag = num("abschlag")
    vorjahr = num("vorjaehrerverbrauch")

    today = dt.date.today()
    billing_start = parse_billing_start(settings["billing_start"], today.year)
    if billing_start > today:
        billing_start = parse_billing_start(settings["billing_start"], today.year - 1)
    billing_end_date = dt.date(
        billing_start.year + 1, billing_start.month, billing_start.day
    ) - dt.timedelta(days=1)

    readings_in_period = [r for r in readings if r["date"] >= billing_start]
    all_readings_for_scale = [r for r in readings if r["date"] <= billing_start]

    period_m3 = (
        readings_in_period[-1]["value"] - readings_in_period[0]["value"]
        if len(readings_in_period) >= 2
        else 0.0
    )
    if len(readings_in_period) >= 1 and all_readings_for_scale:
        period_m3 += readings_in_period[0]["value"] - all_readings_for_scale[-1]["value"]
    elif len(readings_in_period) >= 1 and readings_in_period[0]["date"] > billing_start:
        period_m3 += 0.0

    period_kwh = period_m3 * brennwert * zustandszahl
    period_work_cost = period_kwh * arbeitspreis / 100
    months_elapsed = max(1, month_diff(today, billing_start) + 1)
    period_base_cost = grundpreis * months_elapsed
    period_cost = period_work_cost + period_base_cost

    total_days = (billing_end_date - billing_start).days + 1
    elapsed_days = min((today - billing_start).days + 1, total_days)
    consumption_forecast_m3 = (
        period_m3 / elapsed_days * total_days if elapsed_days > 0 and period_m3 > 0 else 0.0
    )
    consumption_forecast_kwh = consumption_forecast_m3 * brennwert * zustandszahl

    bonus_monthly = bonus / 12 if settings["bonus_anrechnung"] == "monatlich" else 0.0
    annual_work = consumption_forecast_kwh * arbeitspreis / 100
    annual_base = grundpreis * 12
    annual_total = annual_work + annual_base - bonus - bonus_monthly * 0
    annual_total = max(annual_total, 0.0)

    expected_payments = (abschlag - bonus_monthly) * 12
    forecast_balance = expected_payments - annual_total

    remaining_months = max(1, 12 - months_elapsed)
    recommended = (annual_total - ((abschlag - bonus_monthly) * months_elapsed)) / remaining_months
    if settings["bonus_anrechnung"] == "monatlich":
        recommended += bonus_monthly
    recommended = max(recommended, 0.0)

    delta_last = None
    if len(readings) >= 2:
        r_last, r_prev = readings[-1], readings[-2]
        m3 = r_last["value"] - r_prev["value"]
        days = max(1, (r_last["date"] - r_prev["date"]).days)
        delta_last = {
            "von": r_prev["date"].isoformat(),
            "bis": r_last["date"].isoformat(),
            "m3": round(m3, 3),
            "kwh": round(m3 * brennwert * zustandszahl, 1),
            "kosten": round(m3 * brennwert * zustandszahl * arbeitspreis / 100, 2),
            "tage": days,
            "kwh_pro_tag": round(m3 * brennwert * zustandszahl / days, 1),
        }

    today_index = today.timetuple().tm_yday
    tip_of_day = TIPS[today_index % len(TIPS)]

    return {
        "heute": today.isoformat(),
        "abrechnungszeitraum": {
            "start": billing_start.isoformat(),
            "ende": billing_end_date.isoformat(),
            "monate_vergangen": months_elapsed,
            "monate_verbleibend": 12 - months_elapsed,
        },
        "zeitraum": {
            "verbrauch_m3": round(period_m3, 3),
            "verbrauch_kwh": round(period_kwh, 1),
            "kosten": round(period_cost, 2),
            "arbeit_kosten": round(period_work_cost, 2),
            "grund_kosten": round(period_base_cost, 2),
        },
        "prognose": {
            "verbrauch_m3": round(consumption_forecast_m3, 3),
            "verbrauch_kwh": round(consumption_forecast_kwh, 1),
            "jahreskosten": round(annual_total, 2),
            "erwartete_zahlungen": round(expected_payments, 2),
            "vorauszahlung_saldo": round(forecast_balance, 2),
            "vorjaehrerverbrauch_kwh": round(vorjahr * brennwert * zustandszahl, 1) if vorjahr else None,
        },
        "abschlag": {
            "aktuell": abschlag,
            "empfehlung": round(recommended, 2),
            "differenz": round(recommended - abschlag, 2),
        },
        "letzte_ablesung": delta_last,
        "ablesungen": [
            {"date": r["date"].isoformat(), "value": r["value"]} for r in readings
        ],
        "einstellungen": settings,
        "tipps": TIPS,
        "tipp_des_tages": tip_of_day,
    }


@app.get("/api/dashboard")
def api_dashboard():
    return compute_dashboard()


@app.get("/api/settings")
def api_settings():
    conn = get_db()
    s = load_settings(conn)
    conn.close()
    return s


@app.put("/api/settings")
def api_settings_put(data: SettingsIn):
    conn = get_db()
    save_settings(conn, data.model_dump())
    conn.close()
    return {"ok": True}


@app.post("/api/readings")
def api_add_reading(data: ReadingIn):
    conn = get_db()
    conn.execute(
        "INSERT OR REPLACE INTO readings (date, value) VALUES (?, ?)",
        (data.date.isoformat(), data.value),
    )
    conn.commit()
    conn.close()
    return {"ok": True}


@app.delete("/api/readings/{date}")
def api_delete_reading(date: str):
    conn = get_db()
    conn.execute("DELETE FROM readings WHERE date = ?", (date,))
    conn.commit()
    conn.close()
    return {"ok": True}


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")
