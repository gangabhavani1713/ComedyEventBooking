
const pool = require("../db");

async function expireOldHolds() {
    const events = await pool.query(
        `SELECT DISTINCT event_id
         FROM holds
         WHERE status = 'active'
           AND expires_at <= NOW()`
    );

    for (const row of events.rows) {
        const client = await pool.connect();
        let transactionStarted = false;

        try {
            await client.query("BEGIN");
            transactionStarted = true;

            // Lock event inventory.
            await client.query(
                "SELECT id FROM events WHERE id = $1 FOR UPDATE",
                [row.event_id]
            );

            // Expire only holds that are still active.
            const expired = await client.query(
                `UPDATE holds
                 SET status = 'expired'
                 WHERE event_id = $1
                   AND status = 'active'
                   AND expires_at <= NOW()
                 RETURNING id, quantity`,
                [row.event_id]
            );

            const expiredIds = expired.rows.map(hold => hold.id);

            const releasedSeats = expired.rows.reduce(
                (total, hold) => total + Number(hold.quantity),
                0
            );

            if (expiredIds.length > 0) {
                // Release the exact seats belonging to these holds.
                await client.query(
                    `UPDATE event_seats
                     SET status = 'available',
                         hold_id = NULL,
                         held_until = NULL
                     WHERE event_id = $1
                       AND hold_id = ANY($2::bigint[])
                       AND status = 'held'`,
                    [row.event_id, expiredIds]
                );

                await client.query(
                    `UPDATE events
                     SET held_seats = GREATEST(held_seats - $1, 0)
                     WHERE id = $2`,
                    [releasedSeats, row.event_id]
                );

                console.log(
                    `Released ${releasedSeats} expired seats for event ${row.event_id}`
                );
            }

            await client.query("COMMIT");
            transactionStarted = false;

        } catch (error) {
            if (transactionStarted) {
                await client.query("ROLLBACK");
            }

            console.error("Expiry worker error:", error);

        } finally {
            client.release();
        }
    }
}

function startExpiryWorker() {
    console.log("Automatic hold expiry worker started");

    setInterval(() => {
        expireOldHolds().catch(error => {
            console.error("Expiry worker failed:", error);
        });
    }, 5000);

    expireOldHolds().catch(console.error);
}

module.exports = startExpiryWorker;
