
const express = require("express");
const pool = require("../db");

const router = express.Router();

// Check whether user is logged in
function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({
            message: "Please login first"
        });
    }
    next();
}

// Create a new event (organiser only)
router.post("/create", requireLogin, async (req, res) => {
    try {
        const {
            title,
            description,
            event_date,
            venue,
            capacity
        } = req.body;

        if (!title || !event_date || !venue || !capacity) {
            return res.status(400).json({
                message: "Please fill all required fields"
            });
        }

        const seatCapacity = Number(capacity);
        const eventDate = new Date(event_date);

        if (!Number.isInteger(seatCapacity) || seatCapacity <= 0) {
            return res.status(400).json({
                message: "Capacity must be a positive whole number"
            });
        }

        if (Number.isNaN(eventDate.getTime()) || eventDate <= new Date()) {
            return res.status(400).json({
                message: "Event date must be in the future"
            });
        }

        // Verify organiser role
        const user = await pool.query(
            "SELECT role FROM users WHERE id = $1",
            [req.session.userId]
        );

        if (user.rows.length === 0 || user.rows[0].role !== "organiser") {
            return res.status(403).json({
                message: "Only organisers can create events"
            });
        }

        const result = await pool.query(
            `INSERT INTO events
            (organiser_id, title, description, event_date, venue, capacity)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [
                req.session.userId,
                title,
                description || null,
                eventDate,
                venue,
                seatCapacity
            ]
        );

        res.status(201).json({
            message: "Event created successfully",
            event: result.rows[0]
        });

    } catch (error) {
        console.error("Create event error:", error);
        res.status(500).json({
            message: "Could not create event"
        });
    }
});

// View all events
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                id, title, description, event_date, venue, capacity,
                capacity - held_seats - booked_seats AS available_seats
             FROM events
             ORDER BY event_date ASC`
        );

        res.json(result.rows);

    } catch (error) {
        console.error("Fetch events error:", error);
        res.status(500).json({
            message: "Could not fetch events"
        });
    }
});

module.exports = router;

