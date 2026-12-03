
const express = require("express");
const router = express.Router();
const pool = require("../db");

// Get current availability for an event.
router.get("/:eventId", async (req, res) => {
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

    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Lock the event while updating expired holds.
        const eventResult = await client.query(
            `SELECT id, capacity, held_seats, booked_seats
             FROM events
             WHERE id = $1
             FOR UPDATE`,
            [eventId]
        );

        if (eventResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                message: "Event not found"
            });
        }

        // Expire holds whose two-minute timer has elapsed.
        const expired = await client.query(
            `UPDATE holds
             SET status = 'expired'
             WHERE event_id = $1
               AND status = 'active'
               AND expires_at <= NOW()
             RETURNING quantity`,
            [eventId]
        );

        const releasedQuantity = expired.rows.reduce(
            (total, hold) => total + Number(hold.quantity),
            0
        );

        if (releasedQuantity > 0) {
            await client.query(
                `UPDATE events
                 SET held_seats = held_seats - $1
                 WHERE id = $2
                   AND held_seats >= $1`,
                [releasedQuantity, eventId]
            );
        }

        // Read the latest inventory.
        const updatedResult = await client.query(
            `SELECT id, capacity, held_seats, booked_seats
             FROM events
             WHERE id = $1`,
            [eventId]
        );

        const event = updatedResult.rows[0];

        const availableSeats =
            Number(event.capacity) -
            Number(event.held_seats) -
            Number(event.booked_seats);

        await client.query("COMMIT");
        transactionStarted = false;

        return res.json({
            event_id: event.id,
            capacity: Number(event.capacity),
            held_seats: Number(event.held_seats),
            booked_seats: Number(event.booked_seats),
            available_seats: availableSeats
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Seat availability error:", error);

        return res.status(500).json({
            message: "Unable to load availability"
        });

    } finally {
        client.release();
    }
});

module.exports = router;

