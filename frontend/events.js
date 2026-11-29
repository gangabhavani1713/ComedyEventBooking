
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

            card.append(title, description, venue, date, seats);
            eventsList.appendChild(card);
        });

    } catch (error) {
        eventsList.textContent = "Error loading events. Please try again.";
        console.error(error);
    }
}

loadEvents();
