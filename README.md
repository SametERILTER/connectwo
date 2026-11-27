# Connectwo

Connectwo is a real-time two-player mobile application built with React Native (Expo) and a Go WebSocket backend. Two users connect to the same room using a short room code and can switch between four interactive modes: freehand drawing, live chat, photo sharing, and a Draw & Guess (Pictionary) game.

## Project Structure

```text
Connectwo/
├── backend/                  # Go WebSocket relay server (deployed on Render)
│   ├── main.go               # HTTP/WebSocket upgrade, heartbeat, message loop
│   ├── room.go               # In-memory room manager, 2-client limit, 60s cleanup
│   ├── go.mod
│   └── go.sum
└── Connectwo/                # Expo / React Native mobile application (SDK 58)
    ├── App.js                # Stack navigation and font loading
    ├── app.json              # Expo configuration
    └── src/
        ├── config/           # Local vs Render WebSocket endpoint settings
        ├── components/       # BrutalButton, BrutalCard, TopToast, AmbientBackground
        ├── data/             # Pictionary word bank (categories and difficulties)
        ├── services/         # WebSocketService and SessionStore
        └── screens/          # Home, Room, Drawing, Message, Photo, Pictionary
```

## Architecture and Backend

The backend is a lightweight Go server using `github.com/gorilla/websocket`. It acts as a real-time message relay without a persistent database; all active rooms are stored in memory inside `RoomManager.Rooms`.

### Room Lifecycle and Connection Handling

- **Room Capacity:** Each room supports up to 2 connected clients (Host and Guest). If a third client attempts to join, the server sends `{"type":"error", "message":"Room is full"}` and closes the connection.
- **State Notifications:** When clients join or leave, the server sends `ROOM_STATE` (`userCount`), `USER_JOINED`, and `USER_LEFT` events.
- **Grace Period Cleanup:** When both users leave a room, the server starts a 60-second timer (`cleanupTimer`). If nobody rejoins within 60 seconds, the room is removed from memory. If someone rejoins in time, the timer is cancelled.
- **Thread-Safe Broadcasting:** Because `gorilla/websocket` only allows one concurrent writer per connection, each `Client` has a dedicated write mutex (`writeMu`) and a 10-second write deadline (`WriteText`).
- **Heartbeat and Message Limits:** The server sends a WebSocket `Ping` every 25 seconds and expects a `Pong` or incoming message within 60 seconds (`pongWait`). Dead connections on mobile networks are closed automatically. Incoming messages are capped at 3 MB (`maxMessageSize`).

### Client Session Persistence

On the mobile side, `WebSocketService` maintains a single persistent WebSocket connection per room, handles app foreground/background reconnects (`AppState`), and stops automatic reconnection when a fatal server error (such as a full room) is received.

`SessionStore` (connected to React via `useSyncExternalStore`) records incoming chat messages, photos, and drawing strokes in memory even when the user is currently viewing a different mode screen. Switching between Drawing, Chat, Photo, and Draw & Guess preserves the current room's history until the user leaves the room or joins a different room code.

## Features

### 1. Home and Room Lobby (`HomeScreen`, `RoomScreen`)
- **Create or Join:** Hosts generate a random 5-character room code; guests enter a code to join.
- **Lobby Presence:** Displays whether the other player is connected and highlights which mode screen the other player is currently viewing.
- **Room Code Copy:** One-tap copy to clipboard with a toast notification.
- **Hardware Back Handling:** Pressing the system back button inside any mode returns to the lobby; pressing back in the lobby opens the Leave Room confirmation modal.

### 2. Freehand Drawing (`DrawingScreen`)
- **Real-Time SVG Canvas:** Uses `react-native-svg` and `react-native-reanimated` shared values for smooth local and remote stroke rendering on a normalized `1000`-unit coordinate space.
- **Colors and Tools:** Includes a 6-color palette, a `Clear` button, an `Undo` button (removes the user's own last stroke and syncs via `UNDO`), and a geometric `Eraser` tool (detects segment intersection with existing strokes and removes them via `ERASE`).

### 3. Live Chat (`MessageScreen`)
- **Messaging and Typing Indicator:** Sends `CHAT` messages and throttled `TYPING` status updates (`isTyping` true/false with automatic idle timeout).
- **Animated Reactions:** Users can open a floating reaction bar without dismissing the keyboard. Selecting an emoji triggers a full-screen reaction animation (centered large emoji with smaller falling emoji particles in the background) synced to both devices via `REACTION_EXPRESSION`.

### 4. Photo Sharing (`PhotoScreen`)
- **In-App Camera:** Uses `expo-camera` inside a rounded viewfinder frame with front/back camera switching and silent capture (`shutterSound: false`).
- **Client-Side Compression:** Captured photos are resized to a maximum width of `720px` and compressed to JPEG (`0.5` quality) using `expo-image-manipulator` before being sent as base64 over WebSocket.
- **Feed:** Displays shared photos in chronological order with the latest photo at the bottom, an animated transition from camera to feed, and a fullscreen image modal on tap.

### 5. Draw & Guess / Pictionary (`PictionaryScreen`)
- **Game Setup:** The host configures the number of rounds (`3`, `5`, or `8`), difficulty (`Easy`, `Medium`, `Hard`, `Mixed`), word category (`Animals`, `Food`, `Objects`, `Nature`, `Mixed`), and starting drawer (`Host` or `Guest`).
- **Word Pool:** `pictionaryWords.js` provides categorized English words and tracks used words during a game to avoid repeats.
- **Gameplay and Hints:** Each round runs a 60-second timer and alternates the drawer. The guesser has a live guess ticker and a `Hint` button (once per round) that reveals the first letter of the word.
- **Scoring:** Only the player who guesses correctly earns points (`100` points normally, `50` points if the hint was used). Includes round-end summaries and a final scoreboard screen with `Play Again` and `Back to Room`.

## Tech Stack

- **Mobile:** React Native `0.88.1`, Expo SDK `58`, React Navigation, `react-native-reanimated`, `react-native-svg`, `expo-camera`, `expo-image-manipulator`, `expo-clipboard`, `@expo/vector-icons`
- **Backend:** Go (`net/http`, `sync`, `time`), `github.com/gorilla/websocket`

## Running Locally

### 1. Start the Backend
In `backend/main.go`, set `IS_LOCAL = true` (default port `8080`), then run:

```bash
cd backend
go run .
```

### 2. Configure and Start the Mobile App
In `Connectwo/src/config/config.js`, set `IS_LOCAL = true` and update `LOCAL_IP` to your machine's local network IP address if testing on a physical device. For the hosted Render server, keep `IS_LOCAL = false`.

```bash
cd Connectwo
npm install
npx expo start --go
```

## Deployment (Render)

The `backend/` directory is configured to deploy as a Go web service on Render (`Root Directory: backend`). When `IS_LOCAL = false`, the server reads the `PORT` environment variable provided by Render.
