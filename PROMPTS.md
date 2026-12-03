
# PROMPTS.md

# AI Prompt and Development Log — Comedy Event Booking

Repository: https://github.com/gangabhavani1713/ComedyEventBooking

This document records how AI assistance was used during development, what was generated, problems identified in the suggestions, and the corrections made during implementation.

---

## 1. Date: 2026-11-28 — Project Setup and Technology Selection

**What I asked for:**

I asked for help implementing the Comedy Event Booking assignment on Windows. Initially, I considered using C++, but I needed a simple development setup because I had very few tools installed.

**What the AI produced:**

The AI suggested a development environment and helped me choose Node.js, Express and PostgreSQL for the backend. It also provided installation and configuration instructions.

**What was wrong with the output:**

The initial setup instructions involved WSL and Ubuntu, but WSL installation failed because of a network/DNS error. PowerShell also blocked the npm command because of its execution policy.

**What I did instead:**

I switched to a native Windows development environment using VS Code, Git, Node.js and PostgreSQL. I installed the required npm packages directly and continued development without WSL.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

## 2. Date: 2026-11-29 — Authentication and Session Authorisation

**What I asked for:**

I asked for help fixing the login and registration system. After logging in, some protected API requests were returning `Please login first`.

**What the AI produced:**

The AI suggested configuring Express sessions, placing session middleware before route handlers, and maintaining the session cookie when making authenticated requests.

**What was wrong with the output:**

Testing login and protected endpoints independently did not preserve the session cookie. This made a successful login appear unauthorised when creating a hold. Some route configuration also caused login and authentication endpoint errors.

**What I did instead:**

I used a persistent PowerShell web session with `-WebSession`, corrected the route configuration and verified that authenticated requests could access protected endpoints. I also implemented role checking so only organisers could create events.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

## 3. Date: 2026-11-29 — Booking Confirmation and Idempotency

**What I asked for:**

I asked for a booking confirmation mechanism that converts a successful seat hold into a booking. Retrying the same confirmation request must not create duplicate bookings.

**What the AI produced:**

The AI suggested implementing an idempotency key, checking for an existing booking before inserting a new one, and updating the hold status after confirmation.

**What was wrong with the output:**

A simple application-level check is not sufficient when two identical requests arrive concurrently. Both requests could check for an existing booking before either inserts one.

**What I did instead:**

I used database-level uniqueness constraints on `(user_id, idempotency_key)` and `hold_id`, along with transaction-based booking confirmation. I tested successful booking confirmation and verified the returned booking ID and idempotency key.

A simultaneous retry test remains an important regression test.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

## 4. Date: 2026-11-29 — Concurrency and No-Overselling Guarantee

**What I asked for:**

I asked how to guarantee that multiple users booking seats simultaneously cannot exceed an event's fixed capacity.

**What the AI produced:**

The AI suggested using PostgreSQL transactions, row-level locking with `SELECT ... FOR UPDATE`, and conditional inventory updates.

**What was wrong with the output:**

An application-only availability check followed by a separate update is unsafe. Two requests can read the same available inventory and both attempt to reserve it. Testing only one request at a time would not prove the concurrency requirement.

**What I did instead:**

I implemented database transactions that lock the relevant event and seat rows before checking availability. I also used conditional capacity updates so inventory changes are protected by database-level operations rather than relying only on JavaScript checks.

Concurrent competing requests still need to be tested explicitly to establish the no-overselling guarantee.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

## 5. Date: 2026-11-30 — Cinema-Style Seat Selection

**What I asked for:**

I asked to replace quantity-based booking with an actual cinema-style seat map containing 100 seats, arranged in rows A–J and numbered 1–10.

The required colours were:
- Green — Available
- Blue — Selected
- Red — Booked
- Orange — Temporarily held

I also wanted the exact seat labels to appear in My Bookings.

**What the AI produced:**

The AI suggested creating an `event_seats` database table and implementing seat selection, temporary holds, booking confirmation and cancellation using individual seat labels.

**What was wrong with the output:**

The original quantity-based implementation did not preserve individual seat identities. A frontend-only seat selection system would also allow two users to select the same seat unless the database controlled seat availability.

The confirmation button also needed to be reset correctly before creating another hold.

**What I did instead:**

I implemented database-backed seat allocation, stored seat labels against holds and bookings, and updated the frontend to display the seat map. I also corrected the button state so subsequent bookings could be confirmed.

I tested another booking using different seats.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

## 6. Date: 2026-12-03 — Production Database Migration

**What I asked for:**

I reported that the deployed seat-selection page remained stuck at `Loading seats...` even though the local implementation was working.

**What the AI produced:**

The AI helped inspect the Render logs and identify the following production database error:

`relation "event_seats" does not exist`

It then guided me through creating the missing table and inserting the seat records.

**What was wrong with the output:**

The production database already contained one confirmed booking, but its original seat label was unknown. Assigning an arbitrary seat label to that booking would have created incorrect historical data.

Creating all 100 seats as available would also have contradicted the existing booking count.

**What I did instead:**

I preserved the existing booking and created the `event_seats` table in the production database. I inserted 99 seat records and left A1 without a record because the original booking's actual seat was unknown.

The frontend treats a missing seat record as unavailable, so this avoids falsely assigning a historical seat to the existing customer.

The live seat page and inventory counts must be verified after migration.

**Commit link:** [Add the relevant commit link](https://github.com/gangabhavani1713/ComedyEventBooking/commits/main/)

---

# Additional Verification Checklist

The following tests should be maintained as part of the project's quality checks:

- [ ] Verify registration and login.
- [ ] Verify that normal users cannot create events.
- [ ] Verify that organisers can create events.
- [ ] Verify that concurrent seat reservations cannot oversell inventory.
- [ ] Verify that repeated confirmation with the same idempotency key returns the original booking.
- [ ] Verify that expired holds automatically release seats.
- [ ] Verify that cancelled bookings release their seats.
- [ ] Verify that booked seats cannot be selected again.
- [ ] Verify that My Bookings displays the correct seat labels.
- [ ] Verify production database counts and the deployed seat map.

---

**Development note:** This log records both successful AI assistance and cases where generated suggestions were incomplete or needed verification. Database constraints, transaction behaviour and production data preservation must be validated independently rather than assumed correct from generated code.
