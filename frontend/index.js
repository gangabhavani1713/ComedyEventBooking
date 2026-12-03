
async function checkHomeLogin() {
    const navigation = document.getElementById("navigation");
    const homeActions = document.getElementById("homeActions");

    try {
        const response = await fetch("/api/auth/me", {
            credentials: "include"
        });

        if (response.ok) {
            const data = await response.json();

            // Adjust this if your /me API returns a different structure.
            const user = data.user || data;
            const isOrganiser = user.role === "organiser";

            navigation.innerHTML = `
                <a href="index.html">Home</a>
                <a href="events.html">Events</a>
                <a href="my-bookings.html">My Bookings</a>
                ${isOrganiser ? '<a href="create-event.html">Create Event</a>' : ''}
                <button id="logoutButton" class="btn">Logout</button>
            `;

            homeActions.innerHTML = `
                <a class="btn" href="events.html">Browse Events</a>
                <a class="btn" href="my-bookings.html">My Bookings</a>
                ${isOrganiser ? '<a class="btn" href="create-event.html">Create Event</a>' : ''}
            `;

            document.getElementById("logoutButton")
                .addEventListener("click", async () => {
                    const result = await fetch("/api/auth/logout", {
                        method: "POST",
                        credentials: "include"
                    });

                    if (result.ok) {
                        window.location.href = "login.html";
                    } else {
                        alert("Logout failed.");
                    }
                });
        }
    } catch (error) {
        console.error("Login check failed:", error);
    }
}

checkHomeLogin();
