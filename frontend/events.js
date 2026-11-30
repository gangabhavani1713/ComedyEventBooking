
async function loadEvents() {
    const eventsList = document.getElementById("eventsList");

    try {
        const response = await fetch("/api/events");
        const data = await response.json();

        const events = Array.isArray(data) ? data : data.events;

        if (!response.ok) {
            throw new Error("Unable to load events");
        }

        if (!events || events.length === 0) {
            eventsList.textContent = "No events available right now.";
            return;
        }

        eventsList.innerHTML = "";

        events.forEach(event => {
            const card = document.createElement("div");
            card.style.background = "white";
            card.style.padding = "25px";
            card.style.margin = "20px auto";
            card.style.maxWidth = "500px";
            card.style.borderRadius = "12px";
            card.style.boxShadow = "0 2px 10px #ddd";

            const title = document.createElement("h3");
            title.textContent = event.title;

            const description = document.createElement("p");
            description.textContent = event.description || "Join us for a fun comedy show!";

            const venue = document.createElement("p");
            venue.textContent = "Venue: " + event.venue;

            const date = document.createElement("p");
            date.textContent = "Date: " + new Date(event.event_date).toLocaleString();

            const seats = document.createElement("p");
            seats.textContent = "Available Seats: " + event.available_seats;


            const quantityInput = document.createElement("input");
            quantityInput.type = "number";
            quantityInput.min = "1";
            quantityInput.max = event.available_seats;
            quantityInput.value = "1";
            quantityInput.placeholder = "Number of seats";

            const holdButton = document.createElement("button");
            holdButton.textContent = "Hold Seats";
            holdButton.className = "btn";

            const holdMessage = document.createElement("p");

            holdButton.addEventListener("click", async () => {
                const quantity = Number(quantityInput.value);

                if (!Number.isInteger(quantity) || quantity < 1 ||
                    quantity > Number(event.available_seats)) {
                    holdMessage.textContent = "Enter a valid number of seats.";
                    return;
                }

                holdButton.disabled = true;

                try {
                    const response = await fetch("/api/holds/create", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        credentials: "include",
                        body: JSON.stringify({
                            event_id: event.id,
                            quantity: quantity
                        })
                    });

                    const data = await response.json();

                    if (!response.ok) {
                        throw new Error(data.message || "Could not hold seats");
                    }

                    const hold = data.hold || data;
                    const expiryTime = new Date(hold.expires_at).getTime();

                    holdMessage.textContent = "Seats held successfully!";

                    const timer = document.createElement("p");

                    const confirmButton = document.createElement("button");
                    confirmButton.textContent = "Confirm Booking";
                    confirmButton.className = "btn";

                    confirmButton.addEventListener("click", async () => {
                        confirmButton.disabled = true;

                        try {
                            const response = await fetch("/api/bookings/confirm", {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json"
                                },
                                credentials: "include",
                                body: JSON.stringify({
                                    hold_id: hold.id,
                                    idempotency_key: crypto.randomUUID()
                                })
                            });

                            const result = await response.json();

                            if (!response.ok) {
                                throw new Error(result.message || "Booking failed");
                            }

                            clearInterval(countdown);

                            holdMessage.textContent = "Booking confirmed successfully!";
                            timer.textContent = "Your seats are booked!";
                            confirmButton.textContent = "Booking Confirmed";

                            loadEvents();

                        } catch (error) {
                            holdMessage.textContent = error.message;
                            confirmButton.disabled = false;
                        }
                    });

                    card.appendChild(confirmButton);

                    holdMessage.appendChild(timer);

                    const countdown = setInterval(() => {
                        const remaining = Math.max(0, Math.ceil((expiryTime - Date.now()) / 1000));

                        timer.textContent = "Time remaining: " +
                            Math.floor(remaining / 60) + ":" +
                            String(remaining % 60).padStart(2, "0");

                        if (remaining <= 0) {
                            clearInterval(countdown);
                            timer.textContent = "Hold expired!";
                            holdButton.disabled = false;
                            loadEvents();
                        }
                    }, 1000);

                    holdButton.disabled = true;

                } catch (error) {
                    holdMessage.textContent = error.message;
                    holdButton.disabled = false;
                }
            });

            card.append(
                title,
                description,
                venue,
                date,
                seats,
                quantityInput,
                holdButton,
                holdMessage
            );

            eventsList.appendChild(card);
        });

    } catch (error) {
        eventsList.textContent = "Error loading events. Please try again.";
        console.error(error);
    }
}

async function checkLogin() {
    try {
        const response = await fetch("/api/auth/me", {
            credentials: "include"
        });

        if (!response.ok) {
            alert("Please login first!");
            window.location.href = "login.html";
            return;
        }

        loadEvents();

    } catch (error) {
        alert("Unable to verify login. Please try again.");
        window.location.href = "login.html";
    }
}

checkLogin();

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        try {
            const response = await fetch("/api/auth/logout", {
                method: "POST",
                credentials: "include"
            });

            if (response.ok) {
                alert("Logged out successfully!");
                window.location.href = "login.html";
            } else {
                alert("Logout failed. Please try again.");
            }
        } catch (error) {
            alert("Unable to connect to the server.");
        }
    });
}
