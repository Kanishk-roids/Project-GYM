# 🏋️ MANIT Gym: Card & App-Based Scheduling System

A smart gym slot booking and access management system designed for **MANIT** (Maulana Azad National Institute of Technology). The platform combines a mobile application for booking, physical RFID/smart card hardware for entry verification, and a credibility-based penalty system to ensure fair access for all students.

---

## 📌 Features

### 👤 1. User Profile & Registration
* **Credential-Based Sign Up:** Secure registration using **Scholar ID**, Name/Username, and Password.
* **Fitness Tracking:** Users can log and update their current lifts and Personal Records (PRs) directly in the app.

### 📅 2. Scheduling & Waitlist Management
* **Calendar Booking:** Interactive hourly slot selection for daily workout sessions.
* **Automated Waitlists:** If a slot reaches maximum capacity, users are automatically placed on an admin-monitored waitlist.
* **Pre-Workout Alerts:** Automated push notifications sent **15 minutes** before scheduled time slots.

### 💳 3. Physical Entry & Access Control
* **Smart Card Scanning:** Instant entry validation at the gym gate using a physical card scanner connected to the backend.
* **Strict Time Management:** * **Total Allocated Time:** 60 minutes
  * **Workout Time:** 45 minutes
  * **Buffer Time:** 15 minutes

### ⚖️ 4. Credibility & Accountability System
* **Slot Cancellation:** Free cancellation available prior to the slot start time (instantly frees up the slot for others).
* **Automated Penalty:** Missing a session without canceling triggers an automatic **3-Day Timeout Penalty** and updates the user's credibility score.

---

## 🏗️ System Architecture Flowchart

```text
[User Registration] ──> [Database Profile Creation]
                              │
                              ▼
                  [Schedule Slot (App)] ──> [Push Notification (15 min prior)]
                              │
                              ▼
                   [Physical Card Scan]
                              │
                    ┌─────────┴─────────┐
             (Verified)             (Cancellation Action)
                    │                         │
                    ▼                         ├──> Cancel Before Slot ──> [Free Up Slot]
      [Confirmed 60-Min Session]              │
  (45m Workout + 15m Buffer)                  └──> Missed / Late ────> [3-Day Timeout Penalty]
```

---

### 🛠️ Tech Stack & Requirements
* **Frontend (User App)**
* **Framework:** React / React Native

* **Features:** Push Notifications, Calendar View, PR Tracking Dashboard

* **Backend & Database**
* **Server:** Node.js / Express

**Database:** PostgreSQL / MySQL / SQLite (User profiles, Slot allocations, Credibility scores)

* **Hardware & Entry Integration**
* RFID/NFC Reader / Smart Card Gateway connected via Webhooks/REST API to the central database.

