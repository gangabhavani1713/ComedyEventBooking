
async function checkOrganiser() {
    try {
        const response = await fetch("/api/auth/me", {
            credentials: "include"
        });

        if (!response.ok) {
            alert("Please login first!");
            window.location.href = "login.html";
            return false;
        }

        const user = await response.json();

        if (user.role !== "organiser") {
            alert("Access denied! Organisers only.");
            window.location.href = "events.html";
            return false;
        }

        return true;

    } catch (error) {
        window.location.href = "login.html";
        return false;
    }
}

checkOrganiser();

document.getElementById("eventForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    const message = document.getElementById("message");

    const eventData = {
        title: document.getElementById("title").value,
        description: document.getElementById("description").value,
        event_date: document.getElementById("event_date").value,
        venue: document.getElementById("venue").value,
        capacity: Number(document.getElementById("capacity").value)
    };

    try {
        const response = await fetch("/api/events/create", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "include",
            body: JSON.stringify(eventData)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Event creation failed");
        }

        message.textContent = "Event created successfully!";
        message.style.color = "green";

        document.getElementById("eventForm").reset();

    } catch (error) {
        message.textContent = error.message;
        message.style.color = "red";
    }
});
