# 🔥 Gas-Abschlag Dashboard

Ein offline laufendes Dashboard für den Gasverbrauch deiner Gasheizung – mit einer
kontinuierlich aktualisierten Empfehlung für den monatlichen Abschlag, damit die
Nachzahlung am Ende des Abrechnungsjahres keine böse Überraschung wird.

Läuft lokal per Docker (z. B. auf einem NAS), alle Daten bleiben in einer lokalen
SQLite-Datenbank. Kein Internetzugriff, keine Cloud.

## Funktionen

- **Vertrag & Tarif eintragen**: Arbeitspreis (ct/kWh), Grundpreis (€/Monat), Bonus
  (einmalig oder anteilig monatlich), aktueller Abschlag, Brennwert und Zustandszahl
  (stehen auf jeder Gasrechnung) sowie Beginn des Abrechnungszeitraums.
- **Zählerstände erfassen**: beliebig oft den Wert des Gaszählers in m³ eintragen.
  Das Dashboard zeigt den Verbrauch seit der letzten Ablesung (m³, kWh, Kosten,
  Durchschnitt pro Tag).
- **Abschlags-Empfehlung**: laufende Prognose des Jahresverbrauchs und der
  Jahreskosten, daraus berechnet wie hoch der Abschlag für die restlichen Monate
  der Abrechnungsperiode sein müsste, um auf ca. 0 € Saldo zu landen.
- **Erwarteter Saldo**: zeigt frühzeitig, ob eine Nachzahlung oder Gutschrift
  droht.
- **Tipp des Tages**: gut recherchierte Spartipps für Heizung und Warmwasser,
  täglich ein neuer, per **Pfeiltasten (◀ ▶)** durch alle Tipps blätterbar.

## Installation (Docker / NAS)

```bash
docker compose up -d --build
```

Danach im Browser öffnen: `http://<NAS-IP>:8000`

Die Daten liegen im Ordner `./data` (SQLite) und überleben Container-Updates.

### Ohne Docker

```bash
pip install -r requirements.txt
cd app && uvicorn main:app --port 8000
```

## Wo finde ich Brennwert & Zustandszahl?

Beide Werte stehen auf deiner Gasrechnung bzw. auf der Website deines Netzbetreibres
(z. B. Brennwert ≈ 10 kWh/m³, Zustandszahl ≈ 0,9–1,0, je nach Region unterschiedlich).

**Umrechnung:** `kWh = m³ × Brennwert × Zustandszahl`

## Wie funktioniert die Abschlags-Empfehlung?

1. Aus allen Ablesungen der laufenden Abrechnungsperiode wird der Verbrauch seit
   Periodenbeginn bestimmt (inkl. anteiligem Verbrauch zwischen letzter Ablesung
   vor Periodenbeginn und der ersten Ablesung in der Periode).
2. Hochrechnung auf den Jahresverbrauch anteilig nach verstrichenen Tagen.
3. Jahreskosten = Verbrauch × Arbeitspreis + 12 × Grundpreis − Bonus.
4. Empfehlung = (Prognosekosten − bereits gezahlte Abschläge) / verbleibende Monate.

Je aktueller du abliest, desto genauer wird die Empfehlung. Im Winter kann es sinnvoll
sein, häufiger abzulesen (z. B. wöchentlich), da dort der Großteil des Verbrauchs passiert.

## Hinweis

Die Empfehlung ist eine Schätzung auf Basis deiner Ablesungen und des bisherigen
Wetterverlaufs. Extrem kalte oder milde Restmonate verschieben das Ergebnis
natürlich. Der Anbieter rechnet zusätzlich mit eigenen SOLL-Vorgaben – dieses
Tool hilft dir, die eigene Datenbasis zu haben.
