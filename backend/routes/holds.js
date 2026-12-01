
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

// Hold specific seats for 2 minutes
router.post("/create", requireLogin, async (req, res) => {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        const eventId = Number(req.body.event_id);
        const seatLabels = req.body.seat_labels;

        if (
            !Number.isInteger(eventId) ||
            eventId <= 0 ||
            !Array.isArray(seatLabels) ||
            seatLabels.length < 1 ||
            seatLabels.length > 10 ||
            seatLabels.some(label =>
                typeof label !== "string" ||
               !/^[A-J](?:10|[1-9])$/.test(label)
            ) ||
            new Set(seatLabels).size !== seatLabels.length
        ) {
            return res.status(400).json({
                message: "Select 1 to 10 valid, unique seats"
            });
        }

        await client.query("BEGIN");
        transactionStarted = true;

        // Lock event to serialize seat reservations.
        const eventResult = await client.query(
            "SELECT * FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        if (eventResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(404).json({
                message: "Event not found"
            });
        }

        // Expire old holds and release their individual seats.
        const expired = await client.query(
            `UPDATE holds
             SET status = 'expired'
             WHERE event_id = $1
               AND status = 'active'
               AND expires_at <= NOW()
             RETURNING id, quantity`,
            [eventId]
        );

        if (expired.rows.length > 0) {
            const expiredIds = expired.rows.map(row => row.id);

            const expiredCount = expired.rows.reduce(
                (total, row) => total + Number(row.quantity),
                0
            );

            await client.query(
                `UPDATE event_seats
                 SET status = 'available',
                     hold_id = NULL,
                     held_until = NULL
                 WHERE event_id = $1
                   AND hold_id = ANY($2::bigint[])
                   AND status = 'held'`,
                [eventId, expiredIds]
            );

            await client.query(
                `UPDATE events
                 SET held_seats = GREATEST(held_seats - $1, 0)
                 WHERE id = $2`,
                [expiredCount, eventId]
            );
        }

        // Lock and check the exact seats requested.
        const seatResult = await client.query(
            `SELECT seat_label, status
             FROM event_seats
             WHERE event_id = $1
               AND seat_label = ANY($2::text[])
             ORDER BY seat_label
             FOR UPDATE`,
            [eventId, seatLabels]
        );

        if (seatResult.rows.length !== seatLabels.length) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(400).json({
                message: "Some selected seats do not exist"
            });
        }

        const unavailable = seatResult.rows.filter(
            seat => seat.status !== "available"
        );

        if (unavailable.length > 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(409).json({
                message: "Some seats are no longer available",
                unavailable_seats: unavailable.map(
                    seat => seat.seat_label
                )
            });
        }

        const quantity = seatLabels.length;

        const event = eventResult.rows[0];

        const available = Number(event.capacity) -
            Number(event.booked_seats) -
            Number(event.held_seats) +
            expired.rows.reduce(
                (total, row) => total + Number(row.quantity), 0
            );

        if (available < quantity) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(409).json({
                message: "Not enough seats available"
            });
        }

        // Create the hold.
        const holdResult = await client.query(
            `INSERT INTO holds
             (user_id, event_id, quantity, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '2 minutes')
             RETURNING id, event_id, quantity, status, expires_at`,
            [req.session.userId, eventId, quantity]
        );

        const hold = holdResult.rows[0];

        // Mark the exact selected seats as held.
        const updateResult = await client.query(
            `UPDATE event_seats
             SET status = 'held',
                 hold_id = $1,
                 held_until = $2
             WHERE event_id = $3
               AND seat_label = ANY($4::text[])
               AND status = 'available'`,
            [hold.id, hold.expires_at, eventId, seatLabels]
        );

        if (updateResult.rowCount !== quantity) {
            throw new Error("Could not reserve all selected seats");
        }

        await client.query(
            `UPDATE events
             SET held_seats = held_seats + $1
             WHERE id = $2`,
            [quantity, eventId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        res.status(201).json({
            message: "Selected seats held successfully for 2 minutes",
            hold,
            seat_labels: seatLabels
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Hold error:", error);

        res.status(500).json({
            message: "Could not hold selected seats"
        });

    } finally {
        client.release();
    }
});


// Cancel an active hold
router.post("/cancel/:id", requireLogin, async (req, res) => {
    const holdId = Number(req.params.id);

    if (!Number.isInteger(holdId) || holdId <= 0) {
        return res.status(400).json({
            message: "Invalid hold ID"
        });
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        const info = await client.query(
            `SELECT event_id
             FROM holds
             WHERE id = $1 AND user_id = $2`,
            [holdId, req.session.userId]
        );

        if (info.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(404).json({
                message: "Hold not found"
            });
        }

        const eventId = info.rows[0].event_id;

        await client.query(
            "SELECT id FROM events WHERE id = $1 FOR UPDATE",
            [eventId]
        );

        const result = await client.query(
            `SELECT *
             FROM holds
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [holdId, req.session.userId]
        );

        const hold = result.rows[0];

        if (
            hold.status !== "active" ||
            new Date(hold.expires_at) <= new Date()
        ) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(409).json({
                message: "Hold is no longer active"
            });
        }

        await client.query(
            `UPDATE holds
             SET status = 'cancelled'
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
             SET held_seats = held_seats - $1
             WHERE id = $2`,
            [hold.quantity, eventId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        res.json({
            message: "Hold cancelled and seats released"
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Hold cancellation error:", error);

        res.status(500).json({
            message: "Could not cancel hold"
        });

    } finally {
        client.release();
    }
});

module.exports = router;
