
async function loadMyBookings() {
    const bookingsList = document.getElementById("bookingsList");

    try {
        const response = await fetch("/api/bookings/my", {
            credentials: "include"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Unable to load bookings");
        }

        const bookings = data.bookings || [];
        const holds = data.holds || [];

        bookingsList.innerHTML = "";

        if (bookings.length === 0 && holds.length === 0) {
            bookingsList.textContent =
                "You have no bookings or active holds yet.";
            return;
        }

        function createCard() {
            const card = document.createElement("div");
            card.style.background = "white";
            card.style.padding = "20px";
            card.style.margin = "20px auto";
            card.style.maxWidth = "500px";
            card.style.borderRadius = "12px";
            card.style.boxShadow = "0 2px 10px #ddd";
            return card;
        }

        // Display bookings.
        bookings.forEach(booking => {
            const card = createCard();

            const title = document.createElement("h3");
            title.textContent = booking.title || "Comedy Event";

            const quantity = document.createElement("p");
            quantity.textContent =
                "Total Seats: " + booking.quantity;

            const venue = document.createElement("p");
            venue.textContent =
                "Venue: " + (booking.venue || "Not available");

            const eventDate = document.createElement("p");
            eventDate.textContent =
                "Event Date: " +
                (booking.event_date
                    ? new Date(booking.event_date).toLocaleString()
                    : "Not available");

            const status = document.createElement("p");
            status.textContent = "Status: " + booking.status;

            const date = document.createElement("p");
            date.textContent =
                "Booking Date: " +
                new Date(booking.created_at).toLocaleString();

            card.append(
                title,
                quantity,
                venue,
                eventDate,
                status,
                date
            );

            if (booking.status === "confirmed") {
                const cancelButton = document.createElement("button");
                cancelButton.type = "button";
                cancelButton.textContent = "Cancel Booking";
                cancelButton.className = "btn";

                cancelButton.addEventListener("click", async () => {
                    if (!confirm("Are you sure you want to cancel this booking?")) {
                        return;
                    }

                    cancelButton.disabled = true;

                    try {
                        const cancelResponse = await fetch(
                            `/api/bookings/cancel/${booking.id}`,
                            {
                                method: "POST",
                                credentials: "include"
                            }
                        );

                        const result = await cancelResponse.json();

                        if (!cancelResponse.ok) {
                            throw new Error(
                                result.message || "Cancellation failed"
                            );
                        }

                        alert("Booking cancelled successfully!");
                        await loadMyBookings();

                    } catch (error) {
                        alert(error.message);
                        cancelButton.disabled = false;
                    }
                });

                card.appendChild(cancelButton);
            }

            bookingsList.appendChild(card);
        });

        // Display holds.
        holds.forEach(hold => {
            const card = createCard();

            const title = document.createElement("h3");
            title.textContent = hold.title || "Comedy Event";

            const quantity = document.createElement("p");
            quantity.textContent =
                "Held Seats: " + hold.quantity;

            const venue = document.createElement("p");
            venue.textContent =
                "Venue: " + (hold.venue || "Not available");

            const status = document.createElement("p");
            status.textContent = "Status: " + hold.status;

            const timer = document.createElement("p");
            const expiryTime = new Date(hold.expires_at).getTime();

            function updateTimer() {
                const remaining = Math.max(
                    0,
                    Math.ceil((expiryTime - Date.now()) / 1000)
                );

                timer.textContent =
                    "Time remaining: " +
                    Math.floor(remaining / 60) + ":" +
                    String(remaining % 60).padStart(2, "0");

                if (remaining <= 0) {
                    clearInterval(countdown);
                    timer.textContent = "Hold expired. Refreshing...";
                    setTimeout(loadMyBookings, 1500);
                }
            }

            const countdown = setInterval(updateTimer, 1000);
            updateTimer();

            const cancelButton = document.createElement("button");
            cancelButton.type = "button";
            cancelButton.textContent = "Cancel Hold";
            cancelButton.className = "btn";
            cancelButton.addEventListener("click", async () => {
                if (!confirm("Are you sure you want to cancel this hold?")) {
                    return;
                }

                cancelButton.disabled = true;

                try {
                    const cancelResponse = await fetch(
                        `/api/holds/cancel/${hold.id}`,
                        {
                            method: "POST",
                            credentials: "include"
                        }
                    );

                    const result = await cancelResponse.json();

                    if (!cancelResponse.ok) {
                        throw new Error(
                            result.message || "Hold cancellation failed"
                        );
                    }

                    clearInterval(countdown);
                    alert("Hold cancelled successfully!");
                    await loadMyBookings();

                } catch (error) {
                    alert(error.message);
                    cancelButton.disabled = false;
                }
            });

            card.append(
                title,
                quantity,
                venue,
                status,
                timer,
                cancelButton
            );

            bookingsList.appendChild(card);
        });

    } catch (error) {
        bookingsList.textContent = error.message;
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

        loadMyBookings();

    } catch (error) {
        alert("Unable to verify login.");
        window.location.href = "login.html";
    }
}

checkLogin();
