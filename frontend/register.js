
document.getElementById("registerForm").addEventListener("submit", async function(event) {
    event.preventDefault();

    const name = document.getElementById("name").value;
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;

    const message = document.getElementById("message");

    try {
        const response = await fetch("/api/auth/register", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ name, email, password }),
            credentials: "include"
        });

        const data = await response.json();

        if (response.ok) {
            message.textContent = "Registration successful! Please login.";
            message.style.color = "green";

            setTimeout(() => {
                window.location.href = "login.html";
            }, 1500);
        } else {
            message.textContent = data.message || "Registration failed";
            message.style.color = "red";
        }

    } catch (error) {
        message.textContent = "Unable to connect to server";
        message.style.color = "red";
    }
});
