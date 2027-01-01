> [!WARNING]
> **This app is vibe coded.** An AI wrote it and I have **not** read the code.
> It exists purely as a productivity tool for myself. It is not a product, there is no support, and you should not trust it with anything important. Use it at your own risk.

# <img src="docs/icon.png" width="36" alt=""> BusinessBrain

I treat myself as a business, so I need somewhere to track people, follow-ups and money. Notion never quite fit, so this is my own version: a small Windows desktop app that keeps everything in one file on my computer.

![Adding someone from a group chat, finding them in the graph, finishing a follow-up and checking the money page](docs/demo.gif)

*Everyone and every number in these pictures is made up.*

## What it does

### Today
What is late, what is due today, what is coming up, and what can happen whenever. Ticking something off asks how it went and what the next step is, so nobody quietly drops off the list. The side shows people I'm losing touch with, people I want to know but have no plan for, and bills about to go out.

![Today page](docs/today.png)

### Notes
Ideas, meeting notes and checklists. Notes save as I type and can be linked to people and companies, so they also show up on that person's page and in the graph. `#` makes a heading, `-` a list, `- [ ]` a checkbox and `**text**` bold.

![Notes page](docs/notes.png)

### People and companies
- A filled blue dot is an actual contact. An orange ring is someone I would like to know.
- "Add several" takes a pasted list of names, which is handy for group chats.
- Each person has next steps, connections, notes and a history.
- Companies have their own page and show who works there.

![People page in dark mode](docs/people-dark.png)

### Graph
People and companies with the connections between them. Opening someone I don't know yet shows "Ways in": who I already know that could lead me there.

![Graph page](docs/graph.png)

### Money
Net worth over time, money in and out for each month, where it went, and every transaction. Subscriptions and bills have their own table with the monthly and yearly total. Clicking "Paid" adds the payment to that month and moves to the next date.

![Money page](docs/money.png)
![Subscriptions and bills](docs/bills.png)

## Get the app

**Download it:** get `BusinessBrain.exe` from the [latest release](../../releases/latest) and run it. Windows may warn you because the app is not signed: choose "More info", then "Run anyway".

**Or build it yourself:** install [Python](https://www.python.org/downloads/) 3.11 or newer, then double-click `build.bat`. The app appears at `dist\BusinessBrain.exe`.

**Or run it from the code:**

```
pip install -r requirements.txt
python app.py
```

The `.exe` adds itself to the Start menu when it opens, so Windows search finds it. If you move the file, open it once from its new place.

**To update:** close the app and replace the `.exe`, or get the new code and run `build.bat` again. Your data is kept somewhere else and stays as it is.

Add `--demo` to either `app.py` or the `.exe` to look around with made-up data. Your own data is not touched.

Dark mode follows Windows, and there is a switch at the bottom of the sidebar.

## My data

- Everything is in one readable file: `%APPDATA%\BusinessBrain\brain.json`. Nothing is sent anywhere.
- **Your data > Download JSON** saves a full backup. **Load JSON** brings one back, and keeps a copy of what was there before.
- A copy is also kept for each day the app is used, for the last 30 days.
- **Bring in from Notion** reads a Notion export ("Markdown & CSV") with contacts, monthly spending and income, or account balances.
- This repository is public, so `.gitignore` leaves out `private/` and all JSON, CSV and zip files.

## Shortcuts

| Key | Does |
| --- | --- |
| Ctrl K | Search everything |
| N | New person |
| A | New next action |
| W | Write a note |
| Ctrl 1 to 7 | Switch page |
| Esc | Close the details panel |

## Changing things

| File | What is in it |
| --- | --- |
| `web/style.css` | The look. All colours are at the top. |
| `web/today.js`, `notes.js`, `people.js`, `graph.js`, `money.js` | One file for each page |
| `brain/store.py` | What is saved, and how |
| `brain/notion.py` | The Notion import |
| `app.py` | Opens the window |

`python -m pytest` runs the tests. `python tools/dev_server.py` shows the demo in a browser, and `node tools/make_demo.js` retakes the pictures above. Every push builds the `.exe` on Windows, opens it, visits every page and checks that saving works.
