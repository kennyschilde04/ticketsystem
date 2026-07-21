# Ticketsystem

Lokales Ticket- und Ideen-Board für zwei Personen. Keine Datenbank: alle Daten liegen als
einzelne JSON-Dateien unter `data/` im Repo. Synchronisiert wird über normales Git
(`pull` / `push`) – wer zieht, hat den aktuellen Stand des anderen inklusive abgehakter Tickets.

## Setup

Voraussetzung: [Node.js](https://nodejs.org) (v18+).

```bash
npm install
npm start
```

Danach im Browser öffnen: **http://localhost:4173**

## Funktionen

- **Tickets**: anlegen mit Titel, Beschreibung, Priorität, Zuständigem und Tags. Per Checkbox
  oder Drag & Drop zwischen den Spalten *Offen / In Arbeit / Erledigt* verschieben.
- **Mindmap**: Notiz-Knoten frei platzieren, per Doppelklick umbenennen, über den
  "Verbinden"-Modus zwei Knoten verbinden.
- **Sync-Leiste** oben rechts: zeigt den aktuellen Branch und ob es ungesicherte Änderungen
  gibt. `Pull` holt den Stand des anderen, `Push` committet `data/` und pusht.

## Wie die Synchronisation funktioniert

Jedes Ticket und jeder Mindmap-Knoten ist eine eigene Datei
(`data/tickets/<id>.json`, `data/ideas/nodes/<id>.json`). Das ist bewusst so gewählt: wenn ihr
beide gleichzeitig unterschiedliche Tickets bearbeitet, gibt es beim `git pull` normalerweise
**keine Merge-Konflikte**, weil jede Person andere Dateien ändert. Ein Konflikt kann nur
entstehen, wenn ihr wirklich dasselbe Ticket gleichzeitig bearbeitet – dann hilft nur, den
Konflikt in der jeweiligen `.json`-Datei manuell aufzulösen (Git markiert das wie gewohnt).

Empfohlener Ablauf:

1. Vor dem Arbeiten: **Pull**-Button klicken (oder `git pull`), damit du den aktuellen Stand hast.
2. Tickets/Ideen bearbeiten.
3. **Push**-Button klicken (oder `git add data && git commit -m "..." && git push`), damit der
   andere deine Änderungen sehen kann.

## Repository

Das Projekt liegt auf GitHub: https://github.com/kennyschilde04/ticketsystem

Der Kollege klont es einmalig:

```bash
git clone https://github.com/kennyschilde04/ticketsystem.git
cd ticketsystem
npm install
npm start
```

**Wichtig:** Damit der Kollege pushen kann (nicht nur pullen), muss er als Collaborator zum
Repo hinzugefügt werden: GitHub → Repo → *Settings* → *Collaborators* → *Add people*.

## Datenstruktur

```
data/
  tickets/
    <id>.json      { id, title, description, status, priority, tags, assignee, createdBy, createdAt, updatedAt }
  ideas/
    nodes/
      <id>.json    { id, text, x, y, color, createdAt, updatedAt }
    edges.json     [{ id, from, to }]
```
