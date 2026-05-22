# 📦 ShipTrack - 3-Folder Architecture Walkthrough & Running Guide

We have successfully restructured **ShipTrack** into a clean three-folder architecture as specified in the approved implementation plan.

---

## 📂 Restructured Folder Layout

Here is the directory structure now active in your workspace:

```
Ship-Track/
├── admin/
│   ├── backend/          # Node.js + Express + Socket.io + MongoDB API (Port 5000)
│   │   ├── models/       # Mongoose schemas (Driver.js, Shipment.js)
│   │   ├── server.js     # Dual-mode server with in-memory DB fallback
│   │   └── package.json
│   └── frontend/         # Vite React Admin Panel on Port 3000
│       ├── src/
│       │   ├── App.jsx   # Login page routing to Admin Dashboard views
│       │   ├── main.jsx
│       │   └── index.css
│       ├── index.html    # CDN scripts for Leaflet, Google Fonts, and Tailwind
│       └── package.json
│
├── user/
│   ├── backend/          # Customer API & Socket Bridge (Port 5001) [NEW]
│   │   ├── models/       # Mongoose schemas (Driver.js, Shipment.js schema copies)
│   │   ├── server.js     # Database query / Socket.io relay server
│   │   └── package.json
│   └── frontend/         # Vite React Customer Tracking App on Port 3001
│       ├── src/
│       │   ├── App.jsx   # Customer lookup landing page -> Live Leaflet tracking map
│       │   ├── main.jsx
│       │   └── index.css
│       ├── index.html
│       └── package.json
│
└── driver/
    └── mobile-app/       # Expo React Native App (for Driver Mobile Tracking)
        ├── App.js        # Driver login, location GPS watch streams, camera captures
        ├── app.json      # Expo configuration
        └── package.json
```

---

## 📡 Port Configurations

* **Central Admin Backend:** Port `5000`
* **Customer User Backend Proxy:** Port `5001`
* **Admin Gated Portal:** Port `3000` (Login: `admin@shiptrack.com` / `admin123`)
* **Customer User Portal:** Port `3001`
* **Driver Mobile Expo App:** Port `8081` (standard Expo Go / Expo web port)

---

## 🚀 How to Launch the Services (Simplified Root Commands)

We have added root helper configuration scripts! You can now run all sub-services directly from their root folders (`admin/`, `user/`, or `driver/`) with a single command. Open separate terminal windows and run:

### 1. Launch Admin Panel (Starts both Backend Port 5000 and Frontend Port 3000)
```bash
cd admin
npm install
npm run dev
```

### 2. Launch Customer App (Starts both Backend Port 5001 and Frontend Port 3001)
```bash
cd user
npm install
npm run dev
```

### 3. Launch Driver Mobile Simulator (Port 8081)
```bash
cd driver
npm install
npm run dev
```
*(Navigate to the browser window opened by Expo to interact with the mobile app interface or scan the QR code to run it on your phone with **Expo Go**).*


---

## 🧪 Testing the End-to-End Flow

Once all servers are active:

1. **Onboard a Driver:**
   - Log in to the **Admin Portal** ([http://localhost:3000](http://localhost:3000)).
   - Go to **Onboard Driver** page, fill in details (e.g. name: `Rahul Kumar`, email: `rahul@shiptrack.com`, password: `secure123`), and submit.
2. **Dispatch a Shipment:**
   - Go to the **New Shipment** page inside the Admin Portal.
   - Click anywhere on the map to set destination coordinates (latitude/longitude update automatically).
   - Select your onboarded driver from the dropdown list.
   - Click **Dispatch Delivery Order**.
   - Copy the generated **Tracking ID** (e.g., `ST-123456`) shown in the success alert.
3. **Log in as Driver:**
   - Go to the **Driver App** interface (Port 8081).
   - Enter the driver's email and password to log in.
   - The app will retrieve and display the active assigned package.
4. **Stream Real-time Location:**
   - Click **Start GPS Delivery Stream** in the Driver App.
   - This starts watching location coordinates (or simulating them in web browser/emulator) and emitting coordinates via WebSocket.
5. **Watch the live client map:**
   - Open the **Customer Portal** ([http://localhost:3001](http://localhost:3001)).
   - Paste the Tracking ID and click **Track Order**.
   - Watch the driver's truck marker (`🚚`) move live on the Leaflet map toward the destination (`📍`).
6. **Deliver Package & Upload Proof:**
   - Click **Take Drop-off Photo Proof** in the Driver App to snap a receipt.
   - Click **Complete & Submit Package**.
   - The Customer Portal will instantly update the status timeline to **Delivered** and display the proof of delivery image!
