
const express = require("express");
const pool = require("../db");

const router = express.Router();

function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ message: "Please login first" });
    }
    next();
}

// Confirm a hold and create a booking
router.post("/confirm", requireLogin, async (req, res) => {
    const holdId = Number(req.body.hold_id);
    const key = req.body.idempotency_key;

    if (!Number.isInteger(holdId) || holdId <= 0 ||
        typeof key !== "string" || !key.trim()) {
        return res.status(400).json({
            message: "Valid hold_id and idempotency_key are required"
        });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // If this key was already used, return the original booking
        const existing = await client.query(
            `SELECT * FROM bookings
             WHERE user_id = $1 AND idempotency_key = $2`,
            [req.session.userId, key]
        );

        if (existing.rows.length > 0) {
            await client.query("COMMIT");
            return res.json({
                message: "Existing booking returned",
                booking: existing.rows[0]
            });
        }

        // Find this user's hold
        const holdInfo = await client.query(
            `SELECT event_id FROM holds
             WHERE id = $1 AND user_id = $2`,
            [holdId, req.session.userId]
        );

        if (holdInfo.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "Hold not found"
            });
        }

        const eventId = holdInfo.rows[0].event_id;

        // Lock event first, then hold
        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        const holdResult = await client.query(
            `SELECT * FROM holds
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [holdId, req.session.userId]
        );

        const hold = holdResult.rows[0];

        if (hold.status !== "active") {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "This hold is no longer active"
            });
        }

        if (new Date(hold.expires_at) <= new Date()) {
            await client.query(
                "UPDATE holds SET status = 'expired' WHERE id = $1",
                [holdId]
            );

            await client.query(
                "UPDATE events SET held_seats = held_seats - $1 WHERE id = $2",
                [hold.quantity, eventId]
            );

            await client.query("COMMIT");

            return res.status(410).json({
                message: "Hold expired. Please hold seats again."
            });
        }

        // Move seats from held to booked
        await client.query(
            `UPDATE events
             SET held_seats = held_seats - $1,
                 booked_seats = booked_seats + $1
             WHERE id = $2`,
            [hold.quantity, eventId]
        );

        await client.query(
            "UPDATE holds SET status = 'confirmed' WHERE id = $1",
            [holdId]
        );

        const bookingResult = await client.query(
            `INSERT INTO bookings
             (user_id, event_id, hold_id, quantity, idempotency_key)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [req.session.userId, eventId, holdId, hold.quantity, key]
        );

        await client.query("COMMIT");

        res.status(201).json({
            message: "Booking confirmed successfully",
            booking: bookingResult.rows[0]
        });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Booking confirmation error:", error);

        // Handle simultaneous requests using the same key
        if (error.code === "23505") {
            const existing = await pool.query(
                `SELECT * FROM bookings
                 WHERE user_id = $1 AND idempotency_key = $2`,
                [req.session.userId, key]
            );

            if (existing.rows.length > 0) {
                return res.json({
                    message: "Existing booking returned",
                    booking: existing.rows[0]
                });
            }
        }

        res.status(500).json({ message: "Could not confirm booking" });
    } finally {
        client.release();
    }
});

// View only the logged-in user's bookings and holds
router.get("/my", requireLogin, async (req, res) => {
    try {
        const bookings = await pool.query(
            `SELECT b.id, b.event_id, b.quantity, b.status,
                    b.created_at, e.title, e.event_date, e.venue
             FROM bookings b
             JOIN events e ON e.id = b.event_id
             WHERE b.user_id = $1
             ORDER BY b.created_at DESC`,
            [req.session.userId]
        );

        const holds = await pool.query(
            `SELECT h.id, h.event_id, h.quantity, h.status,
                    h.expires_at, e.title, e.event_date, e.venue
             FROM holds h
             JOIN events e ON e.id = h.event_id
             WHERE h.user_id = $1
             ORDER BY h.created_at DESC`,
            [req.session.userId]
        );

        res.json({
            bookings: bookings.rows,
            holds: holds.rows
        });

    } catch (error) {
        console.error("My bookings error:", error);
        res.status(500).json({
            message: "Could not fetch your bookings"
        });
    }
});


// Cancel your own confirmed booking
router.post("/cancel/:id", requireLogin, async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({ message: "Invalid booking ID" });
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const bookingInfo = await client.query(
            `SELECT event_id FROM bookings
             WHERE id = $1 AND user_id = $2`,
            [bookingId, req.session.userId]
        );

        if (bookingInfo.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Booking not found" });
        }

        const eventId = bookingInfo.rows[0].event_id;

        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        const bookingResult = await client.query(
            `SELECT * FROM bookings
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [bookingId, req.session.userId]
        );

        const booking = bookingResult.rows[0];

        if (booking.status !== "confirmed") {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "Booking is already cancelled"
            });
        }

        await client.query(
            `UPDATE bookings SET status = 'cancelled'
             WHERE id = $1`,
            [bookingId]
        );

        await client.query(
            `UPDATE events
             SET booked_seats = booked_seats - $1
             WHERE id = $2`,
            [booking.quantity, eventId]
        );

        await client.query("COMMIT");

        res.json({ message: "Booking cancelled successfully" });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error);
        res.status(500).json({ message: "Could not cancel booking" });
    } finally {
        client.release();
    }
});

module.exports = router;
