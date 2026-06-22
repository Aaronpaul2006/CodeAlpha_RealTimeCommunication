# CodeAlpha_RealTimeCommunication

A premium, full-stack real-time communication application (`SyncSphere`) designed for collaborative, multi-user audio/video calls, text chat, whiteboard drawing, and file sharing. This application features secure authorization, responsive layouts, micro-animations, and hard-edged security parameters.

---

## Technical Stack

- **Frontend**: React.js, Vite, React Router DOM, Socket.io-client, Lucide Icons, Custom CSS variables (Dark Theme, Glassmorphism, Responsive Grid / Flexbox).
- **Backend**: Express.js (Node.js), Socket.io (WebSocket framework), Mongoose (MongoDB ODM), Multer (Multipart parser for uploads).
- **Security**: Helmet.js (secured headers), express-rate-limit (auth endpoints limiter), express-validator (field schemas verification), JSON Web Tokens (JWT authorization).
- **Database**: MongoDB (persistent stores for user credentials and shared files metadata).

---

## Core Features

1. **User Authentication**:
   - Multi-user signup/sign-in flows verified via password-hashing (`bcryptjs`).
   - Hardened with rate limiting (max 10 authentication requests per 15 minutes) and input validators.
2. **Multi-User WebRTC Calling**:
   - Peer-to-peer mesh topology calling supported by free Google STUN signaling.
   - Dynamic microphone toggle (mute/unmute) and camera toggle (on/off) features.
3. **Screen Sharing**:
   - Seamless media track swapping allows users to switch between webcam captures and real-time screen sharing with a pulsing "Sharing Screen" indicator.
4. **Collaborative Whiteboard**:
   - Shared HTML5 drawing canvas syncing pen strokes, eraser tools, brush sizing, and color swatches across peers in real time.
5. **Authenticated File Sharing**:
   - Secure uploading of files (up to 10MB) stored on disk, with metadata saved in MongoDB.
   - Live socket notification triggers downloadable links for all users in the channel.
6. **Responsive Dark UI**:
   - Implements a modern `#6C63FF` violet accent dark layout utilizing glassmorphism cards and loading state animation spinners.

---

## Production Security: HTTPS Requirement for WebRTC

> [!IMPORTANT]
> **WebRTC media capture (camera, microphone, and screen share) requires a Secure Context (HTTPS or localhost/127.0.0.1) in all modern browsers.**

In production, browsers block calls to `navigator.mediaDevices.getUserMedia()` and `navigator.mediaDevices.getDisplayMedia()` over unencrypted HTTP connections.

For production deployments, host the client/server on SSL-enabled platforms (e.g. Vercel/Render/Heroku) or route local traffic through an ngrok secure tunnel:
```bash
ngrok http 3000
```

---

## Setup & Running Instructions

Ensure you have [Node.js](https://nodejs.org/) and a running [MongoDB](https://www.mongodb.com/) instance on your machine.

### 1. Repository Setup & Installations
Clone the repository (or navigate to the project directory):
```bash
cd CodeAlpha_RealTimeCommunication
```

Install the backend dependencies:
```bash
cd server
npm install
```

Install the frontend dependencies:
```bash
cd ../client
npm install
```

### 2. Environment Variables (.env Setup)
Create a `.env` file in the `server` directory and add your configuration details:
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/rtc-app
JWT_SECRET=yoursupersecuresecretkey
CLIENT_URL=http://localhost:3000
```

### 3. Running in Development
Start the Express backend server (running on port `5000`):
```bash
cd server
npm run dev
```

Start the React client development server (running on port `3000`):
```bash
cd ../client
npm run dev
```

Open `http://localhost:3000` in your web browser to access the app.

---

## Screenshots Placeholder

*Visual walkthrough of the application features (Whiteboard, Multi-User call grids, File sharing, Dark theme logs):*

| Dashboard / Lobby | Room Lounge Call Grid | Whiteboard Panel |
| :---: | :---: | :---: |
| *[Screenshot: Dashboard]* | *[Screenshot: Room Call Grid]* | *[Screenshot: Whiteboard]* |

| File Shared Notification | Dark Login Layout | Rate Limit Error |
| :---: | :---: | :---: |
| *[Screenshot: Shared Files]* | *[Screenshot: Dark Login]* | *[Screenshot: 429 Rate Limit]* |
