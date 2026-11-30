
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

        const bookings = data.bookings || data;

        if (!Array.isArray(bookings) || bookings.length === 0) {
            bookingsList.textContent = "You have no bookings yet.";
            return;
        }

        bookingsList.innerHTML = "";

        bookings.forEach(booking => {
            const card = document.createElement("div");
            card.style.background = "white";
            card.style.padding = "20px";
            card.style.margin = "20px auto";
            card.style.maxWidth = "500px";
            card.style.borderRadius = "12px";
            card.style.boxShadow = "0 2px 10px #ddd";

            const title = document.createElement("h3");
            title.textContent = booking.title || "Comedy Event";

            const quantity = document.createElement("p");
            quantity.textContent = "Seats: " + booking.quantity;

            const status = document.createElement("p");
            status.textContent = "Status: " + booking.status;

            const date = document.createElement("p");
            date.textContent = "Booking Date: " +
                new Date(booking.created_at).toLocaleString();


            card.append(title, quantity, status, date);

            if (booking.status === "confirmed") {
                const cancelButton = document.createElement("button");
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
                            throw new Error(result.message || "Cancellation failed");
                        }

                        alert("Booking cancelled successfully!");
                        loadMyBookings();

                    } catch (error) {
                        alert(error.message);
                        cancelButton.disabled = false;
                    }
                });

                card.appendChild(cancelButton);
            }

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
