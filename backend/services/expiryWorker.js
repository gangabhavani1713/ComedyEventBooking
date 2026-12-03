
const pool = require("../db");

async function expireOldHolds() {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Find events that have expired active holds.
        const eventResult = await client.query(
            `SELECT DISTINCT event_id
             FROM holds
             WHERE status = 'active'
               AND expires_at <= NOW()
             ORDER BY event_id`
        );

        for (const event of eventResult.rows) {
            const eventId = event.event_id;

            // Lock the event to prevent inventory race conditions.
            await client.query(
                `SELECT id
                 FROM events
                 WHERE id = $1
                 FOR UPDATE`,
                [eventId]
            );

            // Expire holds for this event.
            const expiredResult = await client.query(
                `UPDATE holds
                 SET status = 'expired'
                 WHERE event_id = $1
                   AND status = 'active'
                   AND expires_at <= NOW()
                 RETURNING id, quantity`,
                [eventId]
            );

            if (expiredResult.rows.length === 0) {
                continue;
            }

            const expiredIds = expiredResult.rows.map(
                hold => hold.id
            );

            const releasedQuantity = expiredResult.rows.reduce(
                (total, hold) => total + Number(hold.quantity),
                0
            );

            // Make the held seats available again.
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

            // Update event inventory.
            await client.query(
                `UPDATE events
                 SET held_seats = GREATEST(
                     held_seats - $1, 0
                 )
                 WHERE id = $2`,
                [releasedQuantity, eventId]
            );
        }

        await client.query("COMMIT");
        transactionStarted = false;

    } catch (error) {
        if (transactionStarted) {
            await client.query("ROLLBACK");
        }

        console.error("Hold expiry worker error:", error);

    } finally {
        client.release();
    }
}

function startExpiryWorker() {
    // Check for expired holds every 5 seconds.
    setInterval(() => {
        expireOldHolds();
    }, 5000);

    // Also check immediately when the server starts.
    expireOldHolds();
}

module.exports = startExpiryWorker;
