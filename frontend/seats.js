
const eventId = new URLSearchParams(window.location.search).get("eventId");

const seatMap = document.getElementById("seatMap");
const selectedSeatsText = document.getElementById("selectedSeats");
const selectedCount = document.getElementById("selectedCount");
const availableSeatsText = document.getElementById("availableSeats");
const holdButton = document.getElementById("holdButton");
const confirmButton = document.getElementById("confirmButton");
const cancelButton = document.getElementById("cancelButton");
const holdTimer = document.getElementById("holdTimer");
const message = document.getElementById("message");

let seats = [];
let selectedSeats = new Set();
let activeHold = null;
let idempotencyKey = null;
let timerInterval = null;
let refreshInterval = null;

if (!eventId || !/^\d+$/.test(eventId)) {
    message.textContent = "Invalid event. Please return to Events.";
    holdButton.disabled = true;
} else {
    loadSeats();
    refreshInterval = setInterval(loadSeats, 5000);
}

function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.color = isError ? "#fca5a5" : "#86efac";
}

function updateSelectionDisplay() {
    const labels = Array.from(selectedSeats).sort();

    selectedSeatsText.textContent = labels.length
        ? labels.join(", ")
        : "None";

    selectedCount.textContent =
        `${labels.length} seat${labels.length === 1 ? "" : "s"} selected`;

    holdButton.disabled =
        labels.length === 0 ||
        labels.length > 10 ||
        activeHold !== null;
}

function renderSeats() {
    seatMap.innerHTML = "";

    const seatLookup = new Map(
        seats.map(seat => [seat.seat_label, seat])
    );

    let availableCount = 0;

    for (let rowCode = 65; rowCode <= 74; rowCode++) {
        const rowLetter = String.fromCharCode(rowCode);
        const row = document.createElement("div");
        row.className = "seat-row";

        const rowLabel = document.createElement("span");
        rowLabel.className = "row-label";
        rowLabel.textContent = rowLetter;
        row.appendChild(rowLabel);

        for (let number = 1; number <= 10; number++) {
            const label = `${rowLetter}${number}`;
            const seat = seatLookup.get(label);

            const button = document.createElement("button");
            button.className = "seat";
            button.textContent = number;
            button.type = "button";
            button.setAttribute("aria-label", `Seat ${label}`);

            if (!seat) {
                button.classList.add("booked");
                button.disabled = true;
                button.title = "Seat unavailable";
            } else if (seat.status === "booked") {
                button.classList.add("booked");
                button.disabled = true;
                button.title = "Already booked";
            } else if (seat.status === "held") {
                button.classList.add("held");
                button.disabled = true;
                button.title = "Temporarily held";
            } else {
                availableCount++;
                button.classList.add("available");

                if (selectedSeats.has(label)) {
                    button.classList.remove("available");
                    button.classList.add("selected");
                }

                button.disabled = activeHold !== null;

                button.addEventListener("click", () => {
                    if (activeHold) return;

                    if (selectedSeats.has(label)) {
                        selectedSeats.delete(label);
                    } else {
                        if (selectedSeats.size >= 10) {
                            showMessage(
                                "You can select a maximum of 10 seats.",
                                true
                            );
                            return;
                        }

                        selectedSeats.add(label);
                    }

                    renderSeats();
                    updateSelectionDisplay();
                    showMessage("");
                });
            }

            row.appendChild(button);
        }

        seatMap.appendChild(row);
    }

    availableSeatsText.textContent =
        `${availableCount} seats available in the seat map`;

    updateSelectionDisplay();
}

async function loadSeats() {
    try {
        const response = await fetch(`/api/seats/${eventId}`);

        if (response.status === 401) {
            showMessage("Please login first.", true);
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to load seats");
        }

        const data = await response.json();
        seats = data.seats || [];

        // Remove selections that are no longer available.
        if (!activeHold) {
            for (const label of Array.from(selectedSeats)) {
                const seat = seats.find(item => item.seat_label === label);

                if (!seat || seat.status !== "available") {
                    selectedSeats.delete(label);
                }
            }
        }

        renderSeats();

    } catch (error) {
        console.error(error);
        showMessage("Could not load seats. Please refresh.", true);
    }
}


// Create a two-minute hold for selected seats.
holdButton.addEventListener("click", async () => {
    if (activeHold || selectedSeats.size === 0) return;

    holdButton.disabled = true;

    try {
        const labels = Array.from(selectedSeats).sort();

        const response = await fetch("/api/holds/create", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                event_id: Number(eventId),
                seat_labels: labels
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

        confirmButton.classList.remove("hidden");
        cancelButton.classList.remove("hidden");
        holdButton.classList.add("hidden");

        showMessage("Seats held successfully! Confirm before time runs out.");

        startHoldTimer(activeHold.expires_at);

        await loadSeats();

    } catch (error) {
        showMessage(error.message, true);
        holdButton.disabled = false;
        await loadSeats();
    }
});


// Confirm the booking after a successful hold.
confirmButton.addEventListener("click", async () => {
    if (!activeHold || !idempotencyKey) return;

    confirmButton.disabled = true;

    try {
        const response = await fetch("/api/bookings/confirm", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                hold_id: activeHold.id,
                idempotency_key: idempotencyKey
            })
        });

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Booking failed");
        }

        clearInterval(timerInterval);

        activeHold = null;
        idempotencyKey = null;
        selectedSeats.clear();

        confirmButton.classList.add("hidden");
        cancelButton.classList.add("hidden");
        holdButton.classList.remove("hidden");
        holdTimer.textContent = "";

        showMessage(
            "Booking confirmed! Your seats: " +
            (result.seat_labels || []).join(", ")
        );

        await loadSeats();

    } catch (error) {
        showMessage(error.message, true);
        confirmButton.disabled = false;
        await loadSeats();
    }
});


// Cancel an active hold.
cancelButton.addEventListener("click", async () => {
    if (!activeHold) return;

    cancelButton.disabled = true;

    try {
        const response = await fetch(
            `/api/holds/cancel/${activeHold.id}`,
            { method: "POST" }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Could not cancel hold");
        }

        clearInterval(timerInterval);

        activeHold = null;
        idempotencyKey = null;
        selectedSeats.clear();

        confirmButton.classList.add("hidden");
        cancelButton.classList.add("hidden");
        holdButton.classList.remove("hidden");
        confirmButton.disabled = false;
        cancelButton.disabled = false;
        holdTimer.textContent = "";

        showMessage("Hold cancelled. Your seats are available again.");

        await loadSeats();

    } catch (error) {
        showMessage(error.message, true);
        cancelButton.disabled = false;
        await loadSeats();
    }
});


// Show the remaining hold time.
function startHoldTimer(expiryTime) {
    clearInterval(timerInterval);

    function updateTimer() {
        const remaining = new Date(expiryTime).getTime() - Date.now();

        if (remaining <= 0) {
            clearInterval(timerInterval);

            holdTimer.textContent = "Hold expired.";

            activeHold = null;
            idempotencyKey = null;
            selectedSeats.clear();

            confirmButton.classList.add("hidden");
            cancelButton.classList.add("hidden");
            holdButton.classList.remove("hidden");
            confirmButton.disabled = false;
            cancelButton.disabled = false;

            showMessage(
                "Your hold expired. Please select seats again.",
                true
            );

            loadSeats();
            return;
        }

        const minutes = Math.floor(remaining / 60000);
        const seconds = Math.floor((remaining % 60000) / 1000);

        holdTimer.textContent =
            `Time remaining: ${minutes}:${String(seconds).padStart(2, "0")}`;
    }

    updateTimer();
    timerInterval = setInterval(updateTimer, 1000);
}

window.addEventListener("beforeunload", () => {
    clearInterval(timerInterval);
    clearInterval(refreshInterval);
});
