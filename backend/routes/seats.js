
const express = require("express");
const router = express.Router();
const pool = require("../db");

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

        const eventResult = await client.query(
            `SELECT id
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

        // Expire old holds and release their inventory.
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

            await client.query(
                `UPDATE event_seats
                 SET status = 'available',
                     hold_id = NULL,
                     booking_id = NULL,
                     held_until = NULL
                 WHERE event_id = $1
                   AND status = 'held'
                   AND hold_id = ANY($2::bigint[])`,
                [eventId, expiredIds]
            );

            const releasedQuantity = expired.rows.reduce(
                (total, hold) => total + Number(hold.quantity),
                0
            );

            await client.query(
                `UPDATE events
                 SET held_seats = GREATEST(held_seats - $1, 0)
                 WHERE id = $2`,
                [releasedQuantity, eventId]
            );
        }

        const seatsResult = await client.query(
            `SELECT id, seat_label, status, held_until
             FROM event_seats
             WHERE event_id = $1
             ORDER BY
                 LEFT(seat_label, 1),
                 SUBSTRING(seat_label FROM 2)::INTEGER`,
            [eventId]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        return res.json({
            event_id: eventId,
            seats: seatsResult.rows
        });

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Seat loading error:", error);

        return res.status(500).json({
            message: "Unable to load seats"
        });

    } finally {
        client.release();
    }
});

module.exports = router;
