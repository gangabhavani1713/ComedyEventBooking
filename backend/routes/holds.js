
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

// Create a hold for 1 to 10 seats (2-minute expiry).
router.post("/create", requireLogin, async (req, res) => {
    const eventId = Number(req.body.event_id);
    const quantity = Number(req.body.quantity);

    if (
        !Number.isInteger(eventId) ||
        eventId <= 0 ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10
    ) {
        return res.status(400).json({
            message: "Valid event_id and quantity (1 to 10) are required"
        });
    }

    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Lock the event row to prevent concurrent overselling.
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

        // Expire old holds for this event.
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

        // Read the updated inventory.
        const inventoryResult = await client.query(
            `SELECT capacity, held_seats, booked_seats
             FROM events
             WHERE id = $1`,
            [eventId]
        );

        const event = inventoryResult.rows[0];

        const available =
            Number(event.capacity) -
            Number(event.held_seats) -
            Number(event.booked_seats);

        if (available < quantity) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                message: "Not enough seats available",
                available_seats: available
            });
        }

        // Create the hold.
        const holdResult = await client.query(
            `INSERT INTO holds
             (user_id, event_id, quantity, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '2 minutes')
             RETURNING *`,
            [req.session.userId, eventId, quantity]
        );

        const hold = holdResult.rows[0];

        // Increase held inventory.
        await client.query(
            `UPDATE events
             SET held_seats = held_seats + $1
             WHERE id = $2`,
            [quantity, eventId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        res.status(201).json({
            message: "Seats held successfully for 2 minutes",
            hold,
            available_seats: available - quantity
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Hold creation error:", error);

        res.status(500).json({
            message: "Could not create hold"
        });

    } finally {
        client.release();
    }
});


// Cancel an active hold.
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

        // Always lock the event before the hold.
        await client.query(
            `SELECT id
             FROM events
             WHERE id = $1
             FOR UPDATE`,
            [eventId]
        );

        const holdResult = await client.query(
            `SELECT *
             FROM holds
             WHERE id = $1 AND user_id = $2
             FOR UPDATE`,
            [holdId, req.session.userId]
        );

        const hold = holdResult.rows[0];

        // Use the database clock for expiry checks.
        const expiry = await client.query(
            `SELECT expires_at > NOW() AS is_valid
             FROM holds
             WHERE id = $1`,
            [holdId]
        );

        if (hold.status !== "active" || !expiry.rows[0].is_valid) {
            // If expired, release its inventory in this transaction.
            if (hold.status === "active") {
                await client.query(
                    `UPDATE holds
                     SET status = 'expired'
                     WHERE id = $1`,
                    [holdId]
                );

                await client.query(
                    `UPDATE events
                     SET held_seats = held_seats - $1
                     WHERE id = $2
                       AND held_seats >= $1`,
                    [hold.quantity, eventId]
                );
            }

            await client.query("COMMIT");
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
            `UPDATE events
             SET held_seats = held_seats - $1
             WHERE id = $2
               AND held_seats >= $1`,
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
