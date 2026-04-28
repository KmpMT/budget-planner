# 💰 Budget Planner

A full-stack Budget Planner app built with **Netlify Functions**, **MongoDB**, and **React**.  
Manage budgets and track expenses with a clean, responsive UI.

---

## 👥 Contributors

- Maksym Paraniuk 501

---

## 💡 Main Idea

Budget Planner lets you:
- Create multiple **budgets** (e.g. "July Holiday", "Monthly Groceries")
- Add **expenses** under each budget with categories, dates, and notes
- Track **spending vs. budget** with a live progress bar
- Filter, sort, and paginate both budgets and expenses

Data is stored in **MongoDB Atlas** and served via **Netlify Serverless Functions**.

---

## 🗂️ Project Structure

```
budget-planner/
├── functions/
│   ├── db.js          # MongoDB connection helper
│   ├── helpers.js     # CORS headers + response helper
│   ├── budgets.js     # GET /budgets, POST /budgets
│   ├── budget.js      # GET/PUT/DELETE /budget?id=
│   ├── expenses.js    # GET /expenses, POST /expenses
│   └── expense.js     # GET/PUT/DELETE /expense?id=
├── public/
│   └── index.html     # React frontend (CDN, single file)
├── .env               # Local secrets (DO NOT COMMIT)
├── .env.example       # Template for environment variables
├── .gitignore
├── netlify.toml
├── package.json
└── README.md
```

---

## 🚀 Running Locally

### 1. Clone & install

```bash
git clone <your-repo-url>
cd budget-planner
npm install
npm install -g netlify-cli
```

### 2. Set up MongoDB Atlas

1. Go to [https://cloud.mongodb.com](https://cloud.mongodb.com) and create a free cluster.
2. Create a database user and whitelist your IP.
3. Click **Connect → Drivers** and copy your connection string.

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

```env
MONGO_URI=mongodb+srv://username:password@cluster.mongodb.net/?retryWrites=true&w=majority
DB_NAME=budget-planner
```

> ⚠️ Never commit `.env` to Git — it's already in `.gitignore`.

### 4. Start the dev server

```bash
netlify dev
```

Open [http://localhost:8888](http://localhost:8888) for the frontend.

---

## 🌐 REST API Endpoints

All endpoints are under `/.netlify/functions/`.

### Budgets

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/budgets` | List all budgets (supports `search`, `sortField`, `sortOrder`, `skip`, `take`) |
| `POST` | `/budgets` | Create a new budget |
| `GET` | `/budget?id=` | Get budget details + spending stats |
| `PUT` | `/budget?id=` | Update a budget |
| `DELETE` | `/budget?id=` | Delete budget + cascade delete its expenses |

**Budget fields:** `name` (required), `description`, `totalAmount` (required), `currency` (PLN/EUR/USD/GBP)

### Expenses

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/expenses` | List expenses (supports `budgetId`, `category`, `dateFrom`, `dateTo`, `sortField`, `sortOrder`, `skip`, `take`) |
| `POST` | `/expenses` | Add a new expense |
| `GET` | `/expense?id=` | Get a single expense |
| `PUT` | `/expense?id=` | Update an expense |
| `DELETE` | `/expense?id=` | Delete an expense |

**Expense fields:** `budgetId` (required), `title` (required), `amount` (required), `category`, `date`, `note`  
**Valid categories:** `Food`, `Transport`, `Housing`, `Entertainment`, `Health`, `Shopping`, `Education`, `Other`

---

## ☁️ Deploying to Netlify

### Backend (Functions)

1. Push your code to GitHub.
2. Go to [https://app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git**.
3. Configure:
   - **Build command:** `npm install`
   - **Publish directory:** `public`
   - **Functions directory:** `functions`
4. Add environment variables (`MONGO_URI`, `DB_NAME`) under **Site Settings → Environment Variables**.
5. Click **Deploy**.

### Frontend

The `public/index.html` is automatically served by Netlify as the publish directory.

After deploying, update the `API_BASE` URL in `public/index.html`:

```js
const API_BASE = "https://YOUR-NETLIFY-APP.netlify.app/.netlify/functions";
```

---

## 🔒 Error Handling

- All endpoints return structured JSON errors: `{ "error": "message" }`
- Input validation on all required fields
- Cascade delete: removing a budget also removes all its expenses
- Parent budget existence is checked before creating an expense
- HTTP status codes: `200`, `201`, `400`, `404`, `405`, `500`
