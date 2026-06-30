node # TripQuest — How to Run

This project has **two servers** that must both be running:

| Server | Technology | Port |
|--------|-----------|------|
| Main website | Node.js + Express | 3000 |
| AI chatbot | Python + Flask | 5000 |

---

## Prerequisites — Install These First

| Tool | Download |
|------|----------|
| **Node.js** (v18 or higher) | https://nodejs.org |
| **MongoDB Community** | https://www.mongodb.com/try/download/community |
| **Python 3.10+** | https://www.python.org/downloads |

After installing, verify they work by opening a terminal and running:
```
node -v
mongod --version
python --version
```

---

## Step 1 — Install Node.js Dependencies

Open a terminal in the project root folder and run:

```bash
npm install
```

---

## Step 2 — Install Python Dependencies

Open a **second terminal**, navigate into the `tripquests` folder, and run:

```bash
cd tripquests
pip install -r requirements.txt
```

---

## Step 3 — Start MongoDB

MongoDB must be running before starting the app.

**Windows:** Open a terminal and run:
```bash
mongod
```

If you see `waiting for connections on port 27017`, MongoDB is ready.

> The app connects to: `mongodb://127.0.0.1:27017/TripQuest`
> The database and collections are created automatically on first run.

---

## Step 4 — Start the Flask AI Server

In the terminal that is inside the `tripquests` folder, run:

```bash
python app.py
```

You should see something like:
```
Running on http://0.0.0.0:5000
```

> The `.env` file inside `tripquests/` already has the API keys filled in. No changes needed.

---

## Step 5 — Start the Main Node.js Server

Go back to the **first terminal** (in the project root folder) and run:

```bash
node app.js
```

You should see:
```
MongoDB Connected
Server running on port 3000
```

---

## Step 6 — Open the Website

Open your browser and go to:

```
http://localhost:3000
```

---

## Folder Structure (Quick Reference)

```
tripquest/ (repository root)
├── app.js               ← Main Node.js server (run this)
├── package.json
├── models/              ← MongoDB schemas
├── views/               ← EJS HTML pages
├── public/              ← CSS, JS, images
├── routes/              ← Express routes
├── controllers/
└── tripquests/          ← Python AI server
    ├── app.py           ← Flask server (run this separately)
    ├── requirements.txt
    └── .env             ← API keys (already filled)
```

---

## Troubleshooting

**"Cannot connect to MongoDB"**
→ Make sure `mongod` is running (Step 3).

**"AI server unreachable"**
→ Make sure `python app.py` is running inside the `tripquests` folder (Step 4).
→ The chatbot won't work without it, but the rest of the site will.

**"npm install fails"**
→ Make sure Node.js is installed and you are in the project root folder.

**"Port already in use"**
→ Another program is using port 3000 or 5000. Close it, or restart your PC.
