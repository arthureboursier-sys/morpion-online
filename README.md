# Morpion Online

Version minimale prête à lancer (Node + Socket.IO)

Prerequisites
- Node 18+ (or Node 24+)

Install

```powershell
Set-Location 'C:\Users\augus\Desktop\morpion-online'
npm install
```

Run

```powershell
# default port 3000
$env:PORT=3003; node server.js
# open http://localhost:3003
```

What is included
- Express static server serving `public/`
- Socket.IO multiplayer matchmaking with replay
- Local bot mode (easy/medium/hard) with minimax for hard
- Local stats persisted in `localStorage` (bot/online wins/loses/draws + history)
- Chat (in-room) and connected players list
- Neon/cyberpunk UI theme, particles background, sounds and animations

Notes
- For production, run behind a process manager and configure a stable port.
- Leaderboard persistence currently uses localStorage; to persist globally, implement server-side storage.

Enjoy!