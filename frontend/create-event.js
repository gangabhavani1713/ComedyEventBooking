
const form = document.getElementById("createEventForm");
const message = document.getElementById("message");

form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const eventData = {
        title: document.getElementById("title").value.trim(),
        description: document.getElementById("description").value.trim(),
        event_date: document.getElementById("event_date").value,
        venue: document.getElementById("venue").value.trim(),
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

        const result = await response.json();

        if (response.ok) {
            message.textContent = "Event created successfully!";
            message.style.color = "green";
            form.reset();
        } else {
            message.textContent = result.message || "Event creation failed.";
            message.style.color = "red";
        }

    } catch (error) {
        console.error("Error:", error);
        message.textContent = "Unable to connect to the server.";
        message.style.color = "red";
    }
});
