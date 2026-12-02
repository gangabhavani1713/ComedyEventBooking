async function checkHomeLogin() {
    const navigation = document.getElementById("navigation");
    const homeActions = document.getElementById("homeActions");

    try {
        const response = await fetch("/api/auth/me", {
            credentials: "include"
        });

        if (response.ok) {
            navigation.innerHTML = `
                <a href="index.html">Home</a>
                <a href="events.html">Events</a>
                <a href="my-bookings.html">My Bookings</a>
                <button id="logoutButton" class="btn">Logout</button>
            `;

            homeActions.innerHTML = `
                <a class="btn" href="events.html">Browse Events</a>
                <a class="btn" href="my-bookings.html">My Bookings</a>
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