
const express = require("express");
const pool = require("../db");

const router = express.Router();

function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ message: "Please login first" });
    }
    next();
}

// Hold seats for 2 minutes
router.post("/create", requireLogin, async (req, res) => {
    const client = await pool.connect();

    try {
        const eventId = Number(req.body.event_id);
        const quantity = Number(req.body.quantity);

        if (!Number.isInteger(eventId) || eventId <= 0 ||
            !Number.isInteger(quantity) || quantity <= 0) {
            return res.status(400).json({
                message: "Enter a valid event ID and seat quantity"
            });
        }

        await client.query("BEGIN");

        // Lock event row to prevent overselling
        const eventResult = await client.query(
            "SELECT * FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        if (eventResult.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Event not found" });
        }

        const event = eventResult.rows[0];

        // Expire old holds for this event
        const expired = await client.query(
            `UPDATE holds
             SET status = 'expired'
             WHERE event_id = $1
               AND status = 'active'
               AND expires_at <= NOW()
             RETURNING quantity`,
            [eventId]
        );

        const expiredSeats = expired.rows.reduce(
            (total, hold) => total + hold.quantity,
            0
        );

        if (expiredSeats > 0) {
            await client.query(
                `UPDATE events
                 SET held_seats = held_seats - $1
                 WHERE id = $2`,
                [expiredSeats, eventId]
            );
        }

        const available = Number(event.capacity) -
            Number(event.booked_seats) -
            Number(event.held_seats) +
            expiredSeats;

        if (available < quantity) {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: "Not enough seats available",
                available_seats: available
            });
        }

        await client.query(
            "UPDATE events SET held_seats = held_seats + $1 WHERE id = $2",
            [quantity, eventId]
        );

        const holdResult = await client.query(
            `INSERT INTO holds (user_id, event_id, quantity, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '2 minutes')
             RETURNING id, event_id, quantity, status, expires_at`,
            [req.session.userId, eventId, quantity]
        );

        await client.query("COMMIT");

        res.status(201).json({
            message: "Seats held successfully for 2 minutes",
            hold: holdResult.rows[0]
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Hold error:", error);
        res.status(500).json({ message: "Could not hold seats" });
    } finally {
        client.release();
    }
});


router.post("/cancel/:id", requireLogin, async (req, res) => {
    const holdId = Number(req.params.id);

    if (!Number.isInteger(holdId) || holdId <= 0) {
        return res.status(400).json({ message: "Invalid hold ID" });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const info = await client.query(
            `SELECT event_id FROM holds
             WHERE id = $1 AND user_id = $2`,
            [holdId, req.session.userId]
        );

        if (info.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Hold not found" });
        }

        const eventId = info.rows[0].event_id;

        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        const result = await client.query(
            `SELECT * FROM holds
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [holdId, req.session.userId]
        );

        const hold = result.rows[0];

        if (hold.status !== "active") {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "Hold is no longer active"
            });
        }

        await client.query(
            "UPDATE holds SET status = 'cancelled' WHERE id = $1",
            [holdId]
        );

        await client.query(
            `UPDATE events
             SET held_seats = held_seats - $1
             WHERE id = $2`,
            [hold.quantity, eventId]
        );

        await client.query("COMMIT");

        res.json({ message: "Hold cancelled successfully" });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);
        res.status(500).json({ message: "Could not cancel hold" });
    } finally {
        client.release();
    }
});

module.exports = router;
