
const pool = require("../db");

async function expireOldHolds() {
    // Find events that have expired holds
    const events = await pool.query(
        `SELECT DISTINCT event_id
         FROM holds
         WHERE status = 'active'
           AND expires_at <= NOW()`
    );

    for (const row of events.rows) {
        const client = await pool.connect();

        try {
            await client.query("BEGIN");

            // Lock the event to safely update seat inventory
            await client.query(
                "SELECT id FROM events WHERE id = $1 FOR UPDATE",
                [row.event_id]
            );

            // Expire holds and collect released seats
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
                (total, hold) => total + hold.quantity,
                0
            );

            if (releasedSeats > 0) {
                await client.query(
                    `UPDATE events
                     SET held_seats = held_seats - $1
                     WHERE id = $2`,
                    [releasedSeats, row.event_id]
                );

                console.log(
                    `Released ${releasedSeats} expired seats for event ${row.event_id}`
                );
            }

            await client.query("COMMIT");
        } catch (error) {
            await client.query("ROLLBACK");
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
