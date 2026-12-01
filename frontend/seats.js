
const seatMap = document.getElementById("seatMap");
const selectedSeatsText = document.getElementById("selectedSeats");
const seatCountText = document.getElementById("seatCount");
const continueButton = document.getElementById("continueButton");
const message = document.getElementById("message");

const params = new URLSearchParams(window.location.search);
const eventId = params.get("eventId") || "1";

let selectedSeats = new Set();
let currentSeats = [];
let activeHold = null;
let countdownInterval = null;
let requestInProgress = false;
let idempotencyKey = null;
const summary = document.querySelector(".seat-summary");

// Add countdown and cancellation controls.
const timerText = document.createElement("p");
timerText.id = "holdTimer";
summary.appendChild(timerText);

const cancelHoldButton = document.createElement("button");
cancelHoldButton.textContent = "Cancel Hold";
cancelHoldButton.className = "btn";
cancelHoldButton.style.display = "none";
summary.appendChild(cancelHoldButton);

// Load seats from PostgreSQL.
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
            throw new Error("Unable to load seats");
        }

        currentSeats = await response.json();

        const availableLabels = new Set(
            currentSeats
                .filter(seat => seat.status === "available")
                .map(seat => seat.seat_label)
        );

        selectedSeats = new Set(
            [...selectedSeats].filter(label =>
                availableLabels.has(label)
            )
        );

        displaySeats();

    } catch (error) {
        console.error(error);
        seatMap.textContent = "Unable to load seats. Please refresh.";
    }
}

// Display the 10 x 10 seating layout.
function displaySeats() {
    seatMap.innerHTML = "";

    for (let row = 0; row < 10; row++) {
        const rowLetter = String.fromCharCode(65 + row);

        const rowDiv = document.createElement("div");
        rowDiv.className = "seat-row";

        const rowLabel = document.createElement("span");
        rowLabel.className = "row-label";
        rowLabel.textContent = rowLetter;
        rowDiv.appendChild(rowLabel);

        for (let number = 1; number <= 10; number++) {
            const label = rowLetter + number;

            const seat = currentSeats.find(
                item => item.seat_label === label
            );

            if (!seat) continue;

            const button = document.createElement("button");
            button.className = "seat";
            button.textContent = number;
            button.title = label;

            if (seat.status === "booked") {
                button.classList.add("booked");
                button.disabled = true;
            } else if (seat.status === "held") {
                button.classList.add("held");
                button.disabled = true;
            } else if (selectedSeats.has(label)) {
                button.classList.add("selected");
            } else {
                button.classList.add("available");
            }

            if (seat.status === "available" && !activeHold) {
                button.addEventListener("click", () => {
                    toggleSeat(label);
                });
            } else {
                button.disabled = true;
            }

            rowDiv.appendChild(button);
        }

        seatMap.appendChild(rowDiv);
    }

    updateSelection();
}

// Select or deselect a seat.
function toggleSeat(label) {
    if (activeHold || requestInProgress) return;

    if (selectedSeats.has(label)) {
        selectedSeats.delete(label);
    } else {
        if (selectedSeats.size >= 10) {
            message.textContent = "Maximum 10 seats allowed.";
            return;
        }

        selectedSeats.add(label);
    }

    message.textContent = "";
    displaySeats();
}


function updateSelection() {
    const seats = [...selectedSeats].sort();

    selectedSeatsText.textContent = seats.length
        ? seats.join(", ")
        : "No seats selected";

    seatCountText.textContent = `Total seats: ${seats.length}`;

    continueButton.disabled =
        requestInProgress || (!activeHold && seats.length === 0);

    continueButton.textContent =
        activeHold ? "Confirm Booking" : "Hold Selected Seats";
}


// Create a real database hold.
async function createHold() {
    if (selectedSeats.size === 0 || requestInProgress) return;

    requestInProgress = true;
    updateSelection();
    message.textContent = "Reserving your selected seats...";

    try {
        const response = await fetch("/api/holds/create", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "include",
            body: JSON.stringify({
                event_id: Number(eventId),
                seat_labels: [...selectedSeats].sort()
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not hold seats");
        }

        activeHold = result.hold;
        idempotencyKey = crypto.randomUUID();
        
        selectedSeatsText.textContent =
            result.seat_labels.join(", ");

        seatCountText.textContent =
            `Seats held: ${result.hold.quantity}`;

        selectedSeats.clear();

        continueButton.textContent = "Confirm Booking";
        cancelHoldButton.style.display = "inline-block";

        message.textContent =
            "Seats held successfully! Confirm before the timer ends.";

        startCountdown();
        await loadSeats();

    } catch (error) {
        message.textContent = error.message;
        await loadSeats();

    } finally {
        requestInProgress = false;
        updateSelection();
    }
}

// Show the two-minute countdown.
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

        timerText.textContent =
            `Time remaining: ${minutes}:${String(seconds).padStart(2, "0")}`;

        if (remaining <= 0) {
            clearInterval(countdownInterval);
            activeHold = null;
            idempotencyKey = null;
            cancelHoldButton.style.display = "none";
            timerText.textContent = "Hold expired. Select seats again.";
            message.textContent = "Your hold has expired.";

            continueButton.textContent = "Hold Selected Seats";

            loadSeats();
            updateSelection();
        }
    }

    updateTimer();
    countdownInterval = setInterval(updateTimer, 1000);
}

// Confirm the booking.
async function confirmBooking() {
    if (!activeHold || requestInProgress) return;

    requestInProgress = true;
    updateSelection();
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

        activeHold = null;
        idempotencyKey = null;
        timerText.textContent = "";
        cancelHoldButton.style.display = "none";

        selectedSeatsText.textContent =
            "Booking confirmed!";

        seatCountText.textContent =
            `Booking ID: ${result.booking.id}`;

        message.textContent =
            "Your tickets are confirmed! Enjoy the show.";

        continueButton.textContent = "Booking Confirmed";
        continueButton.disabled = true;

        await loadSeats();

    } catch (error) {
        message.textContent = error.message;

        if (error.message.toLowerCase().includes("expired")) {
            clearInterval(countdownInterval);
            activeHold = null;
            idempotencyKey = null;
            cancelHoldButton.style.display = "none";
            timerText.textContent = "Hold expired.";
            await loadSeats();
        }

    } finally {
        requestInProgress = false;
        updateSelection();

        if (!activeHold && message.textContent.includes("confirmed")) {
            continueButton.disabled = true;
        }
    }
}

// Cancel an active hold.
async function cancelHold() {
    if (!activeHold || requestInProgress) return;

    requestInProgress = true;
    cancelHoldButton.disabled = true;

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
        timerText.textContent = "";
        message.textContent = "Hold cancelled. Seats are available again.";

        cancelHoldButton.style.display = "none";
        continueButton.textContent = "Hold Selected Seats";

        await loadSeats();

    } catch (error) {
        message.textContent = error.message;
        await loadSeats();

    } finally {
        requestInProgress = false;
        cancelHoldButton.disabled = false;
        updateSelection();
    }
}

continueButton.addEventListener("click", () => {
    if (activeHold) {
        confirmBooking();
    } else {
        createHold();
    }
});

cancelHoldButton.addEventListener("click", cancelHold);

// Refresh the seat map every five seconds.
loadSeats();
setInterval(loadSeats, 5000);
