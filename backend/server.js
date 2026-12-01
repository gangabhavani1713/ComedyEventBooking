
require("dotenv").config();

const express = require("express");
const path = require("path");
const session = require("express-session");
const pool = require("./db");
const authRoutes = require("./routes/auth");
const eventRoutes = require("./routes/events");
const holdRoutes = require("./routes/holds");
const bookingRoutes = require("./routes/bookings");
const seatRoutes = require("./routes/seats");
const startExpiryWorker = require("./services/expiryWorker");
const app = express();

// Read JSON requests
app.use(express.json());
app.use(express.static(path.join(__dirname, "../frontend")));
app.use(express.urlencoded({ extended: true }));
// Session middleware MUST come before authentication routes
app.use(
    session({
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            maxAge: 1000 * 60 * 60,
            sameSite: "lax"
        }
    })
);

// Authentication routes
app.use("/api/auth", authRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/holds", holdRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/seats", seatRoutes);
// Home page
app.get("/", (req, res) => {
    res.send("Comedy Event Booking System is Running!");
});

// Health check
app.get("/health", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW()");

        res.json({
            status: "success",
            database: "connected",
            time: result.rows[0].now
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            status: "error",
            message: "Database connection failed"
        });
    }
});

const PORT = process.env.PORT || 3000;

startExpiryWorker();

app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});
