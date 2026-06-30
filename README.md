# 🗺️ TripQuest: A Cultural Travel Platform

[![Node.js](https://img.shields.io/badge/Node.js-v18%2B-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.x-lightgrey.svg)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-green.svg)](https://www.mongodb.com/)
[![Python](https://img.shields.io/badge/Python-3.10%2B-blue.svg)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.x-grey.svg)](https://flask.palletsprojects.com/)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](https://opensource.org/licenses/ISC)
[![IIT Ropar](https://img.shields.io/badge/IIT%20Ropar-HS202-blueviolet.svg)](https://www.iitrpr.ac.in/)

> **Academic Project**  
> **Course:** HS202: Human Geography & Societal Needs  
> **Department:** Department of Humanities and Social Sciences, **Indian Institute of Technology Ropar (IIT Ropar)**  
> **Guided by:** Professor Chandan Behra  

---

## 🌟 Project Overview

**TripQuest** is a comprehensive, cultural travel platform designed to empower local artisans, hosts, and merchants while helping travelers discover "hidden gems" that standard tourist guides overlook. 

Most travel tools funnel visitors to the same over-crowded commercial hotspots. TripQuest disrupts this by prioritizing cultural depth, local storytelling, and direct community benefit. It integrates a responsive Node.js Express server with a Python-based Flask microservice hosting a Retrieval-Augmented Generation (RAG) AI Chatbot.

---

## 🚀 Key Features

### 1. Curated City Explorer & Hidden Gems
- Instead of showing only popularity-ranked tourist hotspots, our database surfaces lesser-known cultural destinations.
- Users can browse cities, filter by interests (heritage, culinary, crafts, adventure), and view detailed information.

### 2. AI Travel Assistant (RAG Chatbot)
- Grounded in our verified, local city database rather than generic training data, avoiding typical AI hallucinations.
- Understands natural queries and provides contextual travel planning support.

### 3. City Comparison Feature
- Allows travelers to input multiple cities and receive a side-by-side analysis of weather, daily costs, top attractions, and custom travel ratings.

### 4. Splitwise-Style Expense Sharing
- Tracks group expenditures during travel. The chatbot records who paid for what and calculates settlements, eliminating manual spreadsheets.

### 5. Weather Detection
- Fetches real-time weather details for destinations via integration with a third-party meteorological API (e.g. OpenWeatherMap).

### 6. Local Partner & Seller Portal (RBAC)
- **Travelers**: Browse, plan, create wishlists, review experiences, and purchase products.
- **Hosts (Approved)**: Post and manage workshops, local heritage tours, and classes.
- **Sellers/Shop Owners (Approved)**: List and sell regional products (handicrafts, organic spices, handlooms) directly.
- **Admins**: Approve or reject host and shop applications to maintain safety and authenticity.

### 7. Multilingual Support
- The frontend and AI assistant support 10+ regional Indian languages (Hindi, Bengali, Marathi, Gujarati, Punjabi, etc.) to ensure digital inclusivity for rural artisans.

---

## 🛠️ Tech Stack & Architecture

### **Architecture Flowchart**
```mermaid
graph TD
    User([User Client]) <--> NodeServer[Node.js Express Server]
    NodeServer <--> MongoDB[(MongoDB Atlas)]
    NodeServer <--> |HTTP API Proxy| WeatherAPI[Weather API]
    NodeServer <--> |POST Request /api/chat| FlaskServer[Python Flask Server]
    FlaskServer <--> |RAG Retrieval| LocalDB[(Local CSV/JSON Database)]
    FlaskServer <--> |Context-Grounded Query| GeminiAPI[OpenAI / Gemini API]
```

- **Frontend**: HTML5, CSS3, Vanilla Javascript (with dynamic HSL themes and floating sun/moon dark mode), EJS templates
- **Backend (Web Server)**: Node.js, Express 5, Passport.js (Google OAuth 2.0), Mongoose ORM
- **Backend (AI Microservice)**: Python 3.10+, Flask, Authlib, OpenAI / Gemini SDK
- **Database**: MongoDB (Atlas & Local)
- **Security & Performance**: Helmet security headers, Express Rate Limiter, Connect-Mongo session storage, Gzip Compression, Bcrypt hashing (cost factor 10)

---

## 📂 Project Directory Structure

```
tripquest/ (repository root)
├── docs/                             # Project Reports and Documentation
│   ├── Report.pdf                    # PDF version of the group project report
│   ├── chatbot_report.md             # AI Chatbot technical specification
│   └── community_features_workflow.md# Guide to Host/Seller role approval flows
├── controllers/                      # Node.js controllers (wishlists, budget, profile, etc.)
├── middleware/                       # Authentication and analytic tracking middlewares
├── models/                           # Mongoose Schemas (User, Experience, Product, Review, etc.)
├── public/                           # Static assets
│   ├── data/                         # State/City JSON datasets
│   ├── images/                       # Team photos and media
│   └── stylesheet/                   # CSS style files (global, reviews, theme)
├── routes/                           # Express route handlers
├── scripts/                          # DB scripts (make-admin.js CLI, gen_city.js)
├── utils/                            # Dataset loader utilities
├── views/                            # EJS templates for all webpages
├── tripquests/                       # Python AI chatbot microservice
│   ├── app.py                        # Flask server entry point
│   ├── requirements.txt              # Python packages list
│   ├── data/                         # CSV and JSON files for chatbot RAG
│   └── static/                       # Standalone chatbot client interface
├── app.js                            # Main Web Server entry point
├── package.json                      # Node packages & scripts
├── package-lock.json                 # Node packages lockfile
├── .env.example                      # Environment variables template
└── .gitignore                        # Global Git ignore rules
```

---

## ⚙️ Getting Started & Local Setup

### **Prerequisites**
Make sure you have the following installed:
- **Node.js** (v18 or higher)
- **Python** (3.10 or higher)
- **MongoDB** (Local Community Server running on port `27017` or a MongoDB Atlas URI)

---

### **Step 1: Set up the main web server**
1. Install Node dependencies:
   ```bash
   npm install
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
3. Open `.env` and fill in your variables (such as `SESSION_SECRET` and `MONGO_URL`).

---

### **Step 2: Set up the Python AI server**
1. Navigate to the `tripquests` directory:
   ```bash
   cd tripquests
   ```
2. Install Python dependencies:
   ```bash
   pip install -r requirements.txt
   ```
3. Start the Flask server:
   ```bash
   python app.py
   ```
   *The chatbot server will start running on http://127.0.0.1:5000.*

---

### **Step 3: Run the web application**
1. Return to the project root folder and start the Node server:
   ```bash
   node app.js
   ```
   *The main website will start running on http://localhost:3000.*

---

## 👥 Project Contributors

| # | Name | Roll Number |
|---|------|-------------|
| **1** | Yash Kumar | 2024EEB1257 |
| **2** | Khush Gupta | 2024EEB1216 |
| **3** | Pradyumna Veer Verma | 2024EEB1229 |
| **4** | Nakshatra Goyal | 2024EEB1226 |
| **5** | Heetansh Jindal | 2024EEB1204 |
| **6** | Ritesh Kumar | 2024EEB1240 |
| **7** | Viraj Kumar Manocha | 2024EEB1256 |
| **8** | Jatin Kushwaha | 2024EEB1211 |
| **9** | Naveen Nanglot | 2024EEB1227 |
| **10**| Anshu Gaur | 2024EEB1183 |

---

## 📄 License

This project is licensed under the [ISC License](LICENSE) (see `package.json`).
