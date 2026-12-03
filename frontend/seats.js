
const availableSeatsText = document.getElementById("availableSeats");
const quantityInput = document.getElementById("quantity");
const holdButton = document.getElementById("holdButton");
const confirmButton = document.getElementById("confirmButton");
const cancelButton = document.getElementById("cancelButton");
const holdTimer = document.getElementById("holdTimer");
const message = document.getElementById("message");

const params = new URLSearchParams(window.location.search);
const eventId = params.get("eventId") || "1";

let activeHold = null;
let idempotencyKey = null;
let countdownInterval = null;
let refreshInterval = null;
let requestInProgress = false;
let bookingCompleted = false;


// Load current event availability.
async function loadSeats() {
    try {
        const response = await fetch(`/api/seats/${eventId}`, {
            credentials: "include"
        });

        if (response.status === 401) {
            window.location.href = "login.html";
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to load availability");
        }

        const result = await response.json();

        availableSeatsText.textContent = result.available_seats;

        quantityInput.max = Math.min(
            10,
            Number(result.available_seats)
        );

        if (!activeHold && !bookingCompleted) {
            holdButton.disabled =
                requestInProgress ||
                Number(result.available_seats) < 1;

            quantityInput.disabled =
                requestInProgress ||
                Number(result.available_seats) < 1;
        }

    } catch (error) {
        console.error(error);
        availableSeatsText.textContent = "Unavailable";
        message.textContent = error.message;
    }
}


// Create a two-minute hold.
async function createHold() {
    if (requestInProgress || activeHold || bookingCompleted) {
        return;
    }

    const quantity = Number(quantityInput.value);

    if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10
    ) {
        message.textContent = "Please select between 1 and 10 seats.";
        return;
    }

    requestInProgress = true;
    holdButton.disabled = true;
    quantityInput.disabled = true;
    message.textContent = "Holding your seats...";

    try {
        const response = await fetch("/api/holds/create", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "include",
            body: JSON.stringify({
                event_id: Number(eventId),
                quantity: quantity
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not hold seats");
        }

        activeHold = result.hold;
        idempotencyKey = crypto.randomUUID();

        confirmButton.disabled = false;
        cancelButton.disabled = false;
        confirmButton.textContent = "Confirm Booking";

        holdButton.disabled = true;
        quantityInput.disabled = true;

        message.textContent =
            `${quantity} seats held successfully! Confirm within 2 minutes.`;

        startCountdown();

        await loadSeats();

    } catch (error) {
        message.textContent = error.message;
        await loadSeats();

    } finally {
        requestInProgress = false;

        if (!activeHold && !bookingCompleted) {
            holdButton.disabled = false;
            quantityInput.disabled = false;
        }
    }
}


// Display the hold countdown.
function startCountdown() {
    clearInterval(countdownInterval);

    function updateTimer() {
        if (!activeHold) return;

        const remaining = Math.max(
            0,
            Math.floor(
                (new Date(activeHold.expires_at).getTime() -
                Date.now()) / 1000
            )
        );

        const minutes = Math.floor(remaining / 60);
        const seconds = remaining % 60;

        holdTimer.textContent =
            `Time remaining: ${minutes}:${String(seconds).padStart(2, "0")}`;

        if (remaining <= 0) {
            clearInterval(countdownInterval);

            activeHold = null;
            idempotencyKey = null;

            confirmButton.disabled = true;
            cancelButton.disabled = true;
            holdButton.disabled = false;
            quantityInput.disabled = false;

            holdTimer.textContent = "Your hold has expired.";
            message.textContent =
                "Hold expired. Please select seats again.";

            loadSeats();
        }
    }

    updateTimer();
    countdownInterval = setInterval(updateTimer, 1000);
}


// Confirm the booking.
async function confirmBooking() {
    if (!activeHold || requestInProgress) return;

    requestInProgress = true;
    confirmButton.disabled = true;
    cancelButton.disabled = true;

    message.textContent = "Confirming your booking...";

    try {
        const response = await fetch("/api/bookings/confirm", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "include",
            body: JSON.stringify({
                hold_id: activeHold.id,
                idempotency_key: idempotencyKey
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Booking failed");
        }

        clearInterval(countdownInterval);

        const booking = result.booking;

        activeHold = null;
        idempotencyKey = null;
        bookingCompleted = true;

        holdTimer.textContent = "";
        confirmButton.disabled = true;
        cancelButton.disabled = true;
        holdButton.disabled = true;
        quantityInput.disabled = true;

        message.textContent =
            `Booking confirmed successfully! Booking ID: ${booking.id}`;

        await loadSeats();

    } catch (error) {
        message.textContent = error.message;

        if (
            error.message.toLowerCase().includes("expired") ||
            error.message.toLowerCase().includes("no longer active")
        ) {
            clearInterval(countdownInterval);

            activeHold = null;
            idempotencyKey = null;

            confirmButton.disabled = true;
            cancelButton.disabled = true;
            holdButton.disabled = false;
            quantityInput.disabled = false;

            holdTimer.textContent = "Hold expired.";
        }

    } finally {
        requestInProgress = false;

        if (activeHold) {
            confirmButton.disabled = false;
            cancelButton.disabled = false;
        }

        await loadSeats();
    }
}


// Cancel the active hold.
async function cancelHold() {
    if (!activeHold || requestInProgress) return;

    requestInProgress = true;
    cancelButton.disabled = true;
    confirmButton.disabled = true;

    try {
        const response = await fetch(
            `/api/holds/cancel/${activeHold.id}`,
            {
                method: "POST",
                credentials: "include"
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not cancel hold");
        }

        clearInterval(countdownInterval);

        activeHold = null;
        idempotencyKey = null;

        holdTimer.textContent = "";
        message.textContent = "Hold cancelled. Seats are available again.";

        holdButton.disabled = false;
        quantityInput.disabled = false;

        await loadSeats();

    } catch (error) {
        message.textContent = error.message;
        await loadSeats();

    } finally {
        requestInProgress = false;

        if (activeHold) {
            confirmButton.disabled = false;
            cancelButton.disabled = false;
        }
    }
}


// Button actions.
holdButton.addEventListener("click", createHold);
confirmButton.addEventListener("click", confirmBooking);
cancelButton.addEventListener("click", cancelHold);


// Initial availability and automatic refresh.
loadSeats();
refreshInterval = setInterval(loadSeats, 5000);
