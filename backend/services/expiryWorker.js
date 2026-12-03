
const pool = require("../db");

async function expireOldHolds() {
    const client = await pool.connect();
    let transactionStarted = false;

    try {
        await client.query("BEGIN");
        transactionStarted = true;

        // Find events that have expired active holds.
        const events = await client.query(
            `SELECT DISTINCT event_id
             FROM holds
             WHERE status = 'active'
               AND expires_at <= NOW()`
        );

        for (const row of events.rows) {
            // Lock the event to protect its inventory.
            await client.query(
                `SELECT id
                 FROM events
                 WHERE id = $1
                 FOR UPDATE`,
                [row.event_id]
            );

            // Expire active holds only once.
            const expired = await client.query(
                `UPDATE holds
                 SET status = 'expired'
                 WHERE event_id = $1
                   AND status = 'active'
                   AND expires_at <= NOW()
                 RETURNING quantity`,
                [row.event_id]
            );

            const releasedSeats = expired.rows.reduce(
                (total, hold) => total + Number(hold.quantity),
                0
            );

            if (releasedSeats > 0) {
                await client.query(
                    `UPDATE events
                     SET held_seats = held_seats - $1
                     WHERE id = $2
                       AND held_seats >= $1`,
                    [releasedSeats, row.event_id]
                );

                console.log(
                    `Released ${releasedSeats} expired seats for event ${row.event_id}`
                );
            }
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

function startExpiryWorker() {
    console.log("Automatic hold expiry worker started");

    setInterval(() => {
        expireOldHolds();
    }, 5000);

    expireOldHolds();
}

module.exports = startExpiryWorker;
