package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// ==============================================================================
// BACKEND CONFIGURATION
// ==============================================================================
// Local run: IS_LOCAL = true (default port 8080)
// Render (live): IS_LOCAL = false (listens on the PORT environment variable set by Render)
const IS_LOCAL = false
const LOCAL_PORT = "8080"

const (
	pongWait       = 60 * time.Second // connection is dropped if no pong/message arrives in this time
	pingPeriod     = 25 * time.Second // must be less than pongWait
	maxMessageSize = 3 << 20          // 3 MB (photos are sent as base64 text)
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	// Allow all connections for now (important for React Native / Web testing)
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	// URL example: ws://localhost:8080/ws/ABCD
	pathParts := strings.Split(r.URL.Path, "/")
	if len(pathParts) < 3 {
		http.Error(w, "Room code is required", http.StatusBadRequest)
		return
	}

	roomCode := pathParts[2]
	if roomCode == "" {
		http.Error(w, "Room code is required", http.StatusBadRequest)
		return
	}

	// Upgrade HTTP connection to WebSocket
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Error upgrading connection:", err)
		return
	}
	conn.SetReadLimit(maxMessageSize)

	client := &Client{
		Conn:     conn,
		RoomCode: roomCode,
	}

	// Join the room
	room := Manager.JoinRoom(roomCode, client)
	if room == nil {
		client.WriteText([]byte(`{"type":"error", "message":"Room is full"}`))
		conn.Close()
		return
	}

	userCount := room.Count()
	log.Printf("Client joined room: %s. Total clients in room: %d\n", roomCode, userCount)

	// Send current room state to the newly connected client
	stateMsg := fmt.Sprintf(`{"type":"ROOM_STATE", "userCount":%d}`, userCount)
	client.WriteText([]byte(stateMsg))

	// Broadcast USER_JOINED and ROOM_STATE to existing clients if 2 users are present
	if userCount == 2 {
		room.BroadcastMessage(client, []byte(`{"type":"USER_JOINED"}`))
		room.BroadcastMessage(client, []byte(stateMsg))
	}

	// Listen for incoming messages from this client
	go listenToClient(client, room)
}

func listenToClient(client *Client, room *Room) {
	done := make(chan struct{})

	defer func() {
		close(done)
		Manager.LeaveRoom(client.RoomCode, client)
		room.BroadcastMessage(client, []byte(`{"type":"USER_LEFT"}`))
		client.Conn.Close()
		log.Printf("Client left room: %s\n", client.RoomCode)
	}()

	// Heartbeat: drop dead connections (mobile network switches, proxy timeouts)
	client.Conn.SetReadDeadline(time.Now().Add(pongWait))
	client.Conn.SetPongHandler(func(string) error {
		client.Conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	go func() {
		ticker := time.NewTicker(pingPeriod)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				// WriteControl is safe to call concurrently with other writers
				if err := client.Conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(writeWait)); err != nil {
					return
				}
			case <-done:
				return
			}
		}
	}()

	for {
		// Read message from the client
		messageType, message, err := client.Conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("error: %v", err)
			}
			break
		}
		client.Conn.SetReadDeadline(time.Now().Add(pongWait))

		// We only care about text messages for drawing data
		if messageType == websocket.TextMessage {
			// Broadcast the raw JSON message to the other person in the room
			room.BroadcastMessage(client, message)
		}
	}
}

func main() {
	http.HandleFunc("/ws/", handleWebSocket)

	port := os.Getenv("PORT")
	if IS_LOCAL || port == "" {
		port = LOCAL_PORT
	}

	envMode := "RENDER (Live)"
	if IS_LOCAL {
		envMode = "LOCAL"
	}

	log.Printf("Connectwo Backend Mode: %s | Server listening on port %s...\n", envMode, port)
	err := http.ListenAndServe(":"+port, nil)
	if err != nil {
		log.Fatal("ListenAndServe:", err)
	}
}
