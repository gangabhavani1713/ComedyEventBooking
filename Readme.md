
# 🎭 Comedy Event Booking System

A web-based comedy event booking application built using Node.js, Express.js and PostgreSQL.

The application allows users to register, log in, browse comedy events, select seats, temporarily hold seats and confirm bookings. Organisers can create events with fixed seating capacity.

## 🌐 Live Application

**Live Website:** https://comedyeventbooking.onrender.com

**GitHub Repository:** https://github.com/gangabhavani1713/ComedyEventBooking

---

## ✨ Features

### 1. User Authentication
- User registration and login.
- Password hashing using bcrypt.
- Session-based authentication.
- Role-based access for users and organisers.

### 2. Event Management
- Organisers can create comedy events.
- Each event has a fixed seating capacity.
- Users can browse available events.
- Event availability is calculated using inventory information.

### 3. Cinema-Style Seat Selection
- 100 seats arranged in 10 rows (A–J).
- Each row contains 10 numbered seats.
- Users can select individual seats.
- Seat labels are saved with bookings.

**Seat colour indicators:**

| Colour | Meaning |
|---|---|
| 🟢 Green | Available |
| 🔵 Blue | Selected |
| 🔴 Red | Booked |
| 🟠 Orange | Temporarily Held |

### 4. Temporary Seat Holds
- Users can temporarily hold selected seats.
- Holds expire automatically after 2 minutes.
- Expired or cancelled holds release seats.
- Other users cannot reserve seats that are already held.

### 5. Booking Confirmation
- Users can confirm successful seat holds.
- Idempotency keys prevent duplicate bookings on retries.
- Confirmed seats become unavailable to other users.

### 6. My Bookings
- Users can view their bookings.
- Bookings display event information and selected seat labels.
- Users can cancel eligible bookings.
- Cancelled bookings release their seats.

### 7. Database-Level Inventory Protection
- PostgreSQL transactions.
- Row-level locking using `SELECT ... FOR UPDATE`.
- Conditional inventory updates.
- Unique constraints for seat allocation and booking idempotency.

These mechanisms are designed to prevent concurrent requests from overselling event capacity.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| HTML | Page structure |
| CSS | User interface and styling |
| JavaScript | Frontend functionality |
| Node.js | Backend runtime |
| Express.js | REST API |
| PostgreSQL | Database |
| pg | PostgreSQL connection |
| bcrypt | Password hashing |
| express-session | Session management |
| dotenv | Environment configuration |
| Git and GitHub | Version control |
| Render | Application and database hosting |

---

## 📁 Project Structure

```text
ComedyEventBooking/
│
├── backend/
│   ├── routes/
│   │   ├── auth.js
│   │   ├── events.js
│   │   ├── holds.js
│   │   ├── bookings.js
│   │   └── seats.js
│   │
│   ├── services/
│   │   └── expiryWorker.js
│   │
│   ├── db.js
│   └── server.js
│
├── frontend/
│   ├── index.html
│   ├── events.html
│   ├── seats.html
│   ├── my-bookings.html
│   ├── css/
│   └── js/
│
├── .env
├── .gitignore
├── package.json
├── package-lock.json
├── PROMPTS.md
└── README.md
```

---

## ⚙️ Prerequisites

Install the following software before running the project locally:

1. Node.js and npm
2. PostgreSQL
3. Visual Studio Code
4. Git

Check the installations:

```bash
node -v
npm -v
git --version
```

Check PostgreSQL:

```bash
psql --version
```

---

## 🚀 Run the Project Locally on Windows

### Step 1: Clone the repository

Open PowerShell:

```powershell
git clone https://github.com/gangabhavani1713/ComedyEventBooking.git
```

Navigate into the project:

```powershell
cd ComedyEventBooking
```

### Step 2: Install dependencies

```powershell
npm install
```

### Step 3: Create the PostgreSQL database

Open PostgreSQL using pgAdmin or psql.

Create the database:

```sql
CREATE DATABASE comedyeventbooking;
```

### Step 4: Configure environment variables

Create a `.env` file in the project root.

Example configuration:

```env
PORT=3000

DB_HOST=localhost
DB_PORT=5432
DB_NAME=comedyeventbooking
DB_USER=postgres
DB_PASSWORD=YOUR_POSTGRES_PASSWORD

SESSION_SECRET=YOUR_RANDOM_SESSION_SECRET
```

Replace the database username and password with your local PostgreSQL credentials.

**Important:** Never commit `.env` or database passwords to GitHub.

### Step 5: Set up the database tables

Run the project's database schema SQL scripts, if provided, in the following dependency order:

1. users
2. events
3. holds
4. bookings
5. event_seats

Ensure the schema includes the required foreign keys, unique constraints and check constraints.

For a new event, the backend must also initialise its seat records.

### Step 6: Start the application

From the project root:

```powershell
node backend/server.js
```

Expected terminal message:

```text
Server running on port 3000
```

### Step 7: Open the application

Visit:

http://localhost:3000

Register an account, log in and start using the application.

---

## 🗄️ Database Design

The application uses PostgreSQL with the following main tables:

| Table | Description |
|---|---|
| users | User accounts and roles |
| events | Event information and capacity |
| holds | Temporary seat reservations |
| bookings | Confirmed and cancelled bookings |
| event_seats | Individual seat availability and allocation |

### Important Database Constraints

- Unique seat label per event.
- Foreign keys linking seats, holds and bookings.
- Positive booking and hold quantities.
- Unique booking idempotency key per user.
- Unique booking reference per hold.
- Valid seat statuses: `available`, `held`, `booked`.

---

## ☁️ Deployment on Render

The application is deployed using Render.

### Step 1: Push code to GitHub

```powershell
git add .
git commit -m "Update Comedy Event Booking application"
git push origin main
```

### Step 2: Create a Render Web Service

1. Open https://render.com/
2. Sign in to your account.
3. Select **New → Web Service**.
4. Connect your GitHub account.
5. Select the `ComedyEventBooking` repository.
6. Configure the service.

Suggested settings:

| Setting | Value |
|---|---|
| Runtime | Node |
| Build Command | `npm install` |
| Start Command | `node backend/server.js` |
| Branch | `main` |

### Step 3: Configure environment variables

Add the following environment variables in Render:

```env
NODE_ENV=production
PORT=10000
DB_HOST=YOUR_RENDER_DATABASE_HOST
DB_PORT=5432
DB_NAME=YOUR_DATABASE_NAME
DB_USER=YOUR_DATABASE_USER
DB_PASSWORD=YOUR_DATABASE_PASSWORD
SESSION_SECRET=YOUR_RANDOM_SESSION_SECRET
```

Use the actual credentials from your Render PostgreSQL database. Do not expose these values publicly.

### Step 4: Configure PostgreSQL

1. Create or select a Render PostgreSQL database.
2. Connect the web service to the database.
3. Apply the complete database schema and any required migrations.
4. Verify that all five application tables exist.
5. Preserve existing production bookings and user records when applying migrations.

### Step 5: Deploy

Click **Deploy** in Render.

Render installs dependencies and starts the application.

Check the deployment logs for errors.

### Step 6: Open the live application

https://comedyeventbooking.onrender.com

---

## 🧪 Testing the Application

The following scenarios should be tested:

| Test Case | Expected Result |
|---|---|
| Register a new user | Account created successfully |
| Login with valid credentials | Login successful |
| Login with invalid credentials | Login rejected |
| Create event as organiser | Event created |
| Create event as normal user | Access denied |
| Browse events | Event list displayed |
| Select available seats | Seats highlighted |
| Hold selected seats | Seats temporarily held |
| Wait for 2-minute expiry | Seats become available again |
| Confirm a hold | Booking created |
| Retry confirmation with same key | Existing booking returned |
| Select an already booked seat | Selection rejected |
| Cancel a booking | Eligible seats released |
| View My Bookings | Booking and seat details displayed |
| Concurrent reservation attempts | No overselling |

---

## 🔐 Security and Reliability

- Passwords are hashed using bcrypt.
- Authentication uses server-side sessions.
- Organiser operations require role authorisation.
- Seat allocation is protected using database transactions and row-level locks.
- Unique constraints protect booking idempotency.
- Temporary holds have an expiry mechanism.
- Environment variables keep database credentials outside source code.

---

## 📝 AI Usage and Development Log

The development process and AI-assisted decisions are documented in:

**[PROMPTS.md](./PROMPTS.md)**

This file records the prompts, generated suggestions, identified problems and corrections made during development.

---

## 👩‍💻 Author

Comedy Event Booking System

Developed as a full-stack web application using Node.js, Express.js and PostgreSQL.

---

## 📄 License

This project was developed for educational and assignment purposes.
```

### Before pushing to GitHub

Two important checks, ra:

1. Make sure `.env` is inside `.gitignore`.
2. The README's database setup should match the actual schema/migration scripts in your repository. Don't claim a fresh database can be initialized automatically unless those scripts are committed.

After saving, run:

```powershell
git add README.md
git commit -m "Add project README with setup and deployment instructions"
git push origin main
``git