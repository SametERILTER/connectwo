package main

import (
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/gorilla/websocket"
)

// ==============================================================================
// BACKEND KONFİGÜRASYON AYARLARI
// ==============================================================================
// Yerelde çalıştırmak için: IS_LOCAL = true (varsayılan port 8080)
// Render canlı sunucusu için: IS_LOCAL = false (Render'ın atadığı PORT çevre değişkenini dinler)
const IS_LOCAL = false
const LOCAL_PORT = "8080"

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

	client := &Client{
		Conn:     conn,
		RoomCode: roomCode,
	}

	// Join the room
	room := Manager.JoinRoom(roomCode, client)
	if room == nil {
		conn.WriteMessage(websocket.TextMessage, []byte(`{"type":"error", "message":"Oda dolu"}`))
		conn.Close()
		return
	}

	log.Printf("Client joined room: %s. Total clients in room: %d\n", roomCode, len(room.Clients))

	// Send current room state to the newly connected client
	stateMsg := fmt.Sprintf(`{"type":"ROOM_STATE", "userCount":%d}`, len(room.Clients))
	conn.WriteMessage(websocket.TextMessage, []byte(stateMsg))

	// Broadcast USER_JOINED and ROOM_STATE to existing clients if 2 users are present
	if len(room.Clients) == 2 {
		room.BroadcastMessage(client, []byte(`{"type":"USER_JOINED"}`))
		room.BroadcastMessage(client, []byte(stateMsg))
	}

	// Listen for incoming messages from this client
	go listenToClient(client, room)
}

func listenToClient(client *Client, room *Room) {
	defer func() {
		Manager.LeaveRoom(client.RoomCode, client)
		room.BroadcastMessage(client, []byte(`{"type":"USER_LEFT"}`))
		client.Conn.Close()
		log.Printf("Client left room: %s\n", client.RoomCode)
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

	envMode := "RENDER (Canlı)"
	if IS_LOCAL {
		envMode = "YEREL (Local)"
	}

	log.Printf("Connectwo Backend Mod: %s | Sunucu dinleniyor: port %s...\n", envMode, port)
	err := http.ListenAndServe(":"+port, nil)
	if err != nil {
		log.Fatal("ListenAndServe:", err)
	}
}
