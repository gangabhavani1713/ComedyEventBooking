
const express = require("express");
const pool = require("../db");

const router = express.Router();

function requireLogin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({
            message: "Please login first"
        });
    }
    next();
}

// Confirm a hold and book its exact seats
router.post("/confirm", requireLogin, async (req, res) => {
    const holdId = Number(req.body.hold_id);
    const key = req.body.idempotency_key;

    if (
        !Number.isInteger(holdId) ||
        holdId <= 0 ||
        typeof key !== "string" ||
        !key.trim()
    ) {
        return res.status(400).json({
            message: "Valid hold_id and idempotency_key are required"
        });
    }

    const idempotencyKey = key.trim();
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Return an existing booking if this key was already used.
        const existing = await client.query(
            `SELECT *
             FROM bookings
             WHERE user_id = $1 AND idempotency_key = $2`,
            [req.session.userId, idempotencyKey]
        );

        if (existing.rows.length > 0) {
            await client.query("COMMIT");
            transactionStarted = false;

            return res.json({
                message: "Existing booking returned",
                booking: existing.rows[0]
            });
        }

        // Find the user's hold.
        const holdInfo = await client.query(
            `SELECT event_id
             FROM holds
             WHERE id = $1 AND user_id = $2`,
            [holdId, req.session.userId]
        );

        if (holdInfo.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                message: "Hold not found"
            });
        }

        const eventId = holdInfo.rows[0].event_id;

        // Always lock the event before locking its hold.
        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        // Recheck idempotency after acquiring the event lock.
        const repeated = await client.query(
            `SELECT *
             FROM bookings
             WHERE user_id = $1 AND idempotency_key = $2`,
            [req.session.userId, idempotencyKey]
        );

        if (repeated.rows.length > 0) {
            await client.query("COMMIT");
            transactionStarted = false;

            return res.json({
                message: "Existing booking returned",
                booking: repeated.rows[0]
            });
        }

        const holdResult = await client.query(
            `SELECT *
             FROM holds
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [holdId, req.session.userId]
        );

        const hold = holdResult.rows[0];

        if (hold.status !== "active") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                message: "This hold is no longer active"
            });
        }

        // Check expiry using PostgreSQL's clock.
        const expiryCheck = await client.query(
            "SELECT expires_at > NOW() AS is_valid FROM holds WHERE id = $1",
            [holdId]
        );

        if (!expiryCheck.rows[0].is_valid) {
            await client.query(
                `UPDATE holds
                 SET status = 'expired'
                 WHERE id = $1`,
                [holdId]
            );

            await client.query(
                `UPDATE event_seats
                 SET status = 'available',
                     hold_id = NULL,
                     held_until = NULL
                 WHERE hold_id = $1
                   AND status = 'held'`,
                [holdId]
            );

            await client.query(
                `UPDATE events
                 SET held_seats = GREATEST(held_seats - $1, 0)
                 WHERE id = $2`,
                [hold.quantity, eventId]
            );

            await client.query("COMMIT");
            transactionStarted = false;

            return res.status(410).json({
                message: "Hold expired. Please select seats again."
            });
        }

        // Verify that this hold actually owns all its individual seats.
        const heldSeats = await client.query(
            `SELECT id
             FROM event_seats
             WHERE event_id = $1
               AND hold_id = $2
               AND status = 'held'
             FOR UPDATE`,
            [eventId, holdId]
        );

        if (heldSeats.rows.length !== Number(hold.quantity)) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                message: "Seat information does not match this hold"
            });
        }

        // Create the booking.
        const bookingResult = await client.query(
            `INSERT INTO bookings
             (user_id, event_id, hold_id, quantity, idempotency_key)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [
                req.session.userId,
                eventId,
                holdId,
                hold.quantity,
                idempotencyKey
            ]
        );

        const booking = bookingResult.rows[0];

        // Change exact seats from held to booked.
        const seatUpdate = await client.query(
            `UPDATE event_seats
             SET status = 'booked',
                 booking_id = $1,
                 hold_id = NULL,
                 held_until = NULL
             WHERE event_id = $2
               AND hold_id = $3
               AND status = 'held'`,
            [booking.id, eventId, holdId]
        );

        if (seatUpdate.rowCount !== Number(hold.quantity)) {
            throw new Error("Could not confirm all selected seats");
        }

        // Update inventory.
        await client.query(
            `UPDATE events
             SET held_seats = held_seats - $1,
                 booked_seats = booked_seats + $1
             WHERE id = $2`,
            [hold.quantity, eventId]
        );

        await client.query(
            `UPDATE holds
             SET status = 'confirmed'
             WHERE id = $1`,
            [holdId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        res.status(201).json({
            message: "Booking confirmed successfully",
            booking
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Booking confirmation error:", error);

        // A concurrent request may have created this booking first.
        if (error.code === "23505") {
            const existing = await pool.query(
                `SELECT *
                 FROM bookings
                 WHERE user_id = $1 AND idempotency_key = $2`,
                [req.session.userId, idempotencyKey]
            );

            if (existing.rows.length > 0) {
                return res.json({
                    message: "Existing booking returned",
                    booking: existing.rows[0]
                });
            }
        }

        res.status(500).json({
            message: "Could not confirm booking"
        });

    } finally {
        client.release();
    }
});


// View the logged-in user's bookings and holds
router.get("/my", requireLogin, async (req, res) => {
    try {
        const bookings = await pool.query(
            `SELECT
                b.id,
                b.event_id,
                b.quantity,
                b.status,
                b.created_at,
                e.title,
                e.event_date,
                e.venue,
                COALESCE(
                    ARRAY(
                        SELECT es.seat_label
                        FROM event_seats es
                        WHERE es.booking_id = b.id
                        ORDER BY es.seat_label
                    ),
                    ARRAY[]::varchar[]
                ) AS seat_labels
             FROM bookings b
             JOIN events e ON e.id = b.event_id
             WHERE b.user_id = $1
             ORDER BY b.created_at DESC`,
            [req.session.userId]
        );

        const holds = await pool.query(
            `SELECT
                h.id,
                h.event_id,
                h.quantity,
                h.status,
                h.expires_at,
                e.title,
                e.event_date,
                e.venue,
                COALESCE(
                    ARRAY(
                        SELECT es.seat_label
                        FROM event_seats es
                        WHERE es.hold_id = h.id
                          AND es.status = 'held'
                        ORDER BY es.seat_label
                    ),
                    ARRAY[]::varchar[]
                ) AS seat_labels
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


// Cancel the logged-in user's confirmed booking
router.post("/cancel/:id", requireLogin, async (req, res) => {
    const bookingId = Number(req.params.id);

    if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({
            message: "Invalid booking ID"
        });
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const bookingInfo = await client.query(
            `SELECT event_id
             FROM bookings
             WHERE id = $1 AND user_id = $2`,
            [bookingId, req.session.userId]
        );

        if (bookingInfo.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                message: "Booking not found"
            });
        }

        const eventId = bookingInfo.rows[0].event_id;

        // Lock event first.
        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        const bookingResult = await client.query(
            `SELECT *
             FROM bookings
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [bookingId, req.session.userId]
        );

        const booking = bookingResult.rows[0];

        if (booking.status !== "confirmed") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                message: "Booking is already cancelled"
            });
        }

        // Release the exact seats belonging to this booking.
        const seatUpdate = await client.query(
            `UPDATE event_seats
             SET status = 'available',
                 booking_id = NULL,
                 hold_id = NULL,
                 held_until = NULL
             WHERE event_id = $1
               AND booking_id = $2
               AND status = 'booked'`,
            [eventId, bookingId]
        );

        if (seatUpdate.rowCount !== Number(booking.quantity)) {
            throw new Error("Could not release all booked seats");
        }

        await client.query(
            `UPDATE bookings
             SET status = 'cancelled'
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
        transactionStarted = false;

        res.json({
            message: "Booking cancelled and seats released"
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Booking cancellation error:", error);

        res.status(500).json({
            message: "Could not cancel booking"
        });

    } finally {
        client.release();
    }
});

module.exports = router;
