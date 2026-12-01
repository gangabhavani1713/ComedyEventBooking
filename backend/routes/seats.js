
const express = require("express");
const router = express.Router();
const pool = require("../db");

// Get all seats for an event
router.get("/:eventId", async (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({
                message: "Please login first"
            });
        }

        const eventId = Number(req.params.eventId);

        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({
                message: "Invalid event ID"
            });
        }

        const result = await pool.query(
            `SELECT seat_label, status, held_until
             FROM event_seats
             WHERE event_id = $1
             ORDER BY seat_label`,
            [eventId]
        );

        res.json(result.rows);

    } catch (error) {
        console.error("Seat loading error:", error);
        res.status(500).json({
            message: "Unable to load seats"
        });
    }
});

module.exports = router;
