
async function loadEvents() {
    const eventsList = document.getElementById("eventsList");

    try {
        const response = await fetch("/api/events", {
            credentials: "include"
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Unable to load events");
        }

        const events = Array.isArray(data) ? data : data.events;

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
            description.textContent =
                event.description || "Join us for a fun comedy show!";

            const venue = document.createElement("p");
            venue.textContent = "Venue: " + event.venue;

            const date = document.createElement("p");
            date.textContent =
                "Date: " + new Date(event.event_date).toLocaleString();

            const seats = document.createElement("p");
            seats.textContent =
                "Available Seats: " + event.available_seats;

            const selectButton = document.createElement("button");
            selectButton.textContent = "Select Seats";
            selectButton.className = "btn";

            selectButton.addEventListener("click", () => {
                window.location.href =
                    `seats.html?eventId=${encodeURIComponent(event.id)}`;
            });

            card.append(
                title,
                description,
                venue,
                date,
                seats,
                selectButton
            );

            eventsList.appendChild(card);
        });

    } catch (error) {
        eventsList.textContent =
            "Error loading events. Please try again.";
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
