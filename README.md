# Düsseldorf – Bahnen ziehen

Wann und wo ist in den Düsseldorfer Hallenbädern Platz zum Bahnenschwimmen? Diese kleine Seite liest
die öffentlichen **Belegungspläne der Bädergesellschaft Düsseldorf** und zeigt:

- **Wohin jetzt?** Das Bad mit den meisten freien Bahnen für deine Startzeit und Schwimmdauer.
  Bei gleicher Ruhe gewinnt das Bad, das in deiner Reihenfolge weiter oben steht.
- **Gute Zeiten** des Tages, also die ruhigen Abschnitte je Bad.
- **Belegungsplan** aller gewählten Becken nebeneinander, in 15-Minuten-Schritten.
- **Die ganze Woche:** Für heute und die nächsten zwei Tage gilt der echte Plan. Für die vier Tage
  danach gibt es eine Prognose aus den vergangenen Wochen.
- **Wie voll ist es?** Aus dem Ticketshop: verkaufte Online-Tickets und Preisstufe je
  Einlassfenster für die nächsten Tage, eine normale Woche (Wochentag × Stunde) und Gruppenbuchungen.
- **Nur 50-m-Bahnen**, wenn das Rheinbad 50 laut Plan auf 50 m läuft (montags, mittwochs und
  freitags von 8 bis 14 Uhr sind es 25-m-Bahnen).

**Online:** <https://alexanderclemen.github.io/duesseldorf-bahnen-ziehen/>

![Screenshot](docs/screenshot.png)

> Kein offizielles Angebot und ohne Verbindung zur Bädergesellschaft Düsseldorf. Die Daten stammen
> aus <https://www.baeder-duesseldorf.de/belegungsplan/> und sind ohne Gewähr. Kurzfristige
> Änderungen und Aushänge gibt es nur dort und vor Ort.

## So funktioniert es

- **Abruf:** `fetch_baeder.py` (nur Python-Standardbibliothek) holt alle 30 Minuten mit einer
  einzigen Anfrage die Pläne aller Bäder und Becken. Daraus schreibt es `plan.json` für die Seite.
- **Verlauf:** Jeder Abruf speichert den Plan jedes Tages unter `/var/lib/baeder/history/`.
  Das sind etwa 80 KB pro Tag für alle Becken; Dateien älter als 400 Tage werden gelöscht.
- **Prognose:** Für die Tage 4 bis 7 rechnet das Skript den Durchschnitt der freien Bahnen am
  gleichen Wochentag der letzten 6 Wochen. Die erste Prognose erscheint eine Woche nach der
  Installation, verlässlich wird sie nach etwa vier Wochen. Ferien und Feiertage werden nicht
  gesondert behandelt.
- **Bewertung:** Die Seite (`www/index.html`, ohne Abhängigkeiten) rechnet im Browser. *Frei*
  heißt: im Schnitt über die Schwimmdauer mindestens ¾ der Bahnen frei. *Ruhig* heißt: mindestens
  die Hälfte.
- **Öffnungszeiten:** Es zählen nur öffentliche Öffnungszeiten. Letzter Einlass ist eine Stunde vor
  Schließung, und raus aus dem Wasser muss man 15 Minuten vorher.
- **Sonderzeiten:** Die Münster-Therme hat Sonderzeiten, die im Belegungsplan fehlen. Sie stehen
  als feste Regeln in `index.html` (`RULES`):
  - Damenschwimmen am 1., 2. und 4. Samstag im Monat, 17:30–19 Uhr
  - Herrenschwimmen am 3. Samstag im Monat, 17:30–19 Uhr
  - Montags nur Seniorenschwimmen, 11–14 Uhr

  Ändern sich diese Zeiten auf der Website, müssen die Regeln von Hand angepasst werden.

## Wie voll ist es? (Ticketshop)

Die Bäder verkaufen Online-Tickets je Einlassfenster mit einem dynamischen Preis: Je voller ein
Fenster erwartet wird, desto teurer (vier Stufen, Erwachsene 4,80 € bis 7,04 €). Der Kalender des
Shops fragt dafür je Bad eine JSON-Adresse ab, die zu jedem Fenster Preis, Plätze und freie Plätze
liefert. Gekauft oder in den Warenkorb gelegt wird nichts.

- **Abruf:** `ticket_load.py` (nur Standardbibliothek) liest stündlich um :55 (05:55 bis 20:55 Uhr)
  alle neun Bäder, also neun Anfragen pro Stunde. Gespeichert wird nur, was sich geändert hat, in
  `/var/lib/baeder/tickets.db` (SQLite). Daraus schreibt es `tickets.json` für die Seite.
- **Leute im Wasser:** Ein Ticket legt nur den Einlass fest (irgendwann im Fenster, z. B. 18:00
  bis 18:59); in den meisten Bädern ist der Aufenthalt nicht begrenzt. `www/tickets.js` verteilt
  die Tickets eines Fensters gleichmäßig über das Fenster und rechnet mit 60 min Aufenthalt (90 min
  in Benrath und Düsselstrand mit 1,5-Stunden-Tickets). Daraus schätzt es, wie viele Leute zu jeder
  Zeit im Wasser sind: einmal mit den schon gebuchten Tickets, einmal üblich. Ohne `tickets.json`,
  etwa auf der GitHub-Seite, zeigt die Seite nichts davon.
- **Eine normale Woche:** Karte unter dem Belegungsplan (Wochentag × Einlassstunde, Anteil verkauft
  bis zum Ende des Fensters, Mittel über die Wochen; ein Ring markiert Zeiten, die jede Woche gut
  besucht sind). Sie erscheint, sobald zwei Wochen Messungen da sind.
- **Im Belegungsplan:** je Stunde ein waagerechter Balken von rechts, wie Googles „Stoßzeiten“,
  um 90° gedreht: grau = üblich im Wasser, pink = mit den schon gebuchten Tickets. Ein Klick öffnet
  den Shop.
- **Im Rest der Seite:** Bei gleich vielen freien Bahnen gewinnt in *Wohin jetzt?* und *Gute
  Zeiten* das Bad mit weniger Andrang. Die Empfehlung zeigt für die eigene Schwimmzeit die Leute im Wasser
  (schon gebucht und üblich; üblich bis dahin aus der Preisstufe), Leute pro freie Bahn und einen
  Link zum Ticketshop.
- **Auswertung im Terminal:** `python3 /opt/baeder/ticket_report.py [bad]`
- **Grenzen:** Viele Tickets kommen erst nach Beginn eines Fensters dazu, vermutlich an der Kasse.
  Deshalb zählt für die normale Woche die letzte Messung im Fenster. Gemessen wird stündlich, also
  ist auch die Kaufzeit nur auf eine Stunde genau bekannt; nachts (20:55 bis 05:55) wird nicht
  gemessen. Fenster sind 72 Stunden vorher buchbar.

## Als GitHub-Seite (ohne eigenen Server)

`.github/workflows/pages.yml` ruft die Pläne alle 30 Minuten ab und veröffentlicht die Seite auf
GitHub Pages. Den Verlauf für die Prognose speichert der Workflow im Branch `data`. Er committet
nur, wenn sich ein Plan geändert hat. In einem Fork einmal einstellen:

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**
2. *Actions →* Workflow **Pages** → **Run workflow** (danach läuft er von selbst)

GitHub führt geplante Läufe manchmal verspätet aus. Ist der Stand älter als zwei Stunden, zeigt die
Seite einen Hinweis.

## Installation (Debian / Ubuntu mit systemd)

```bash
git clone https://github.com/alexanderclemen/duesseldorf-bahnen-ziehen.git
cd duesseldorf-bahnen-ziehen
sudo bash install.sh
```

Das legt den Benutzer `baeder` an, kopiert das Skript nach `/opt/baeder` und die Seite nach
`/var/www/baeder`. Dazu kommen ein Timer, der alle 30 Minuten abruft, und einer für die
Ticketdaten (stündlich um :55). Der Dienst läuft in einer
systemd-Sandbox und darf nur in `/var/www/baeder` und `/var/lib/baeder` schreiben.

Danach braucht `/var/www/baeder` noch einen Webserver, zum Beispiel
[Caddy](https://caddyserver.com) mit `Caddyfile.example`. Zum schnellen Ausprobieren ohne
Installation:

```bash
python3 fetch_baeder.py www/plan.json      # Verlauf landet dann in /var/lib/baeder, oder:
STATE_DIRECTORY=./history python3 fetch_baeder.py www/plan.json
TICKETS_DB=./tickets.db TICKETS_JSON=www/tickets.json python3 ticket_load.py
cd www && python3 -m http.server 8000      # http://localhost:8000
```

## Eigene Auswahl

Auf der Seite unter **Bäder** kannst du Becken an- und abwählen und mit ↑ ↓ in deine Reihenfolge
bringen. Der Browser merkt sich das. Ohne eigene Wahl sind alle Schwimmer- und Sportbecken gewählt.

Eine feste Vorauswahl für alle, die deine Installation öffnen, legst du mit `www/config.json` fest
(siehe `www/config.example.json`). Die Kennungen haben die Form `standort:becken-id` und stehen in
`plan.json` unter `pools[].id`.

## Auf einer eigenen Website einbinden

Die Seite ist eine einzige statische Datei. Kopiere `www/index.html` und `www/fonts/` in einen Ordner
deiner Website und lege daneben eine `config.json` mit `data_url` an (siehe
`www/config.example.json`). Die Seite holt sich die Daten dann von der GitHub-Seite dieses Projekts,
und deine Website braucht keinen eigenen Abruf.

## Bitte fair abrufen

Die Pläne ändern sich selten. Bitte ruf sie nicht öfter als alle 30 Minuten ab, wie es der Timer
tut. Den Ticketshop liest `ticket_load.py` höchstens einmal pro Stunde und Bad, nur zu den
Öffnungszeiten. Wer die Skripte ändert, trägt bitte in `USER_AGENT` eine eigene Kontaktadresse ein.

## Lizenz

Code: MIT, siehe [LICENSE](LICENSE). Die Schrift Plus Jakarta Sans steht unter der SIL Open Font
License ([www/fonts/OFL-LICENSE.txt](www/fonts/OFL-LICENSE.txt)).

---

*English:* A small self-hosted page that reads the public lane plans of the Düsseldorf public pools
and recommends when and where to swim laps, with a 7-day view: real plan for 3 days, then a forecast
from past weeks, and an hourly reading of the ticket shop's dynamic prices and free places per
entry window to show how full the pools usually are. Python standard library plus one static HTML file. MIT licence.
