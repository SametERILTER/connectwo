package main

import (
	"log"
	"sync"

	"github.com/gorilla/websocket"
)

// Client represents a single websocket connection
type Client struct {
	Conn     *websocket.Conn
	RoomCode string
}

// Room represents a room containing up to 2 clients
type Room struct {
	Clients map[*Client]bool
	mu      sync.Mutex // For thread-safe operations on the room
}

// RoomManager holds all active rooms
type RoomManager struct {
	Rooms map[string]*Room
	mu    sync.Mutex // For thread-safe operations on the manager
}

// Global Manager instance
var Manager = RoomManager{
	Rooms: make(map[string]*Room),
}

// JoinRoom adds a client to a room or creates it if it doesn't exist
func (m *RoomManager) JoinRoom(code string, client *Client) *Room {
	m.mu.Lock()
	defer m.mu.Unlock()

	room, exists := m.Rooms[code]
	if !exists {
		// Create new room
		room = &Room{
			Clients: make(map[*Client]bool),
		}
		m.Rooms[code] = room
	}

	room.mu.Lock()
	if len(room.Clients) < 2 {
		room.Clients[client] = true
	} else {
		room.mu.Unlock()
		return nil // Room is full
	}
	room.mu.Unlock()

	return room
}

// LeaveRoom removes a client from a room
func (m *RoomManager) LeaveRoom(code string, client *Client) {
	m.mu.Lock()
	defer m.mu.Unlock()

	room, exists := m.Rooms[code]
	if exists {
		room.mu.Lock()
		delete(room.Clients, client)
		isEmpty := len(room.Clients) == 0
		room.mu.Unlock()

		if isEmpty {
			delete(m.Rooms, code) // Clean up empty room
			log.Printf("Room %s is empty and has been deleted.", code)
		}
	}
}

// BroadcastMessage sends a message to all clients in the room EXCEPT the sender
func (r *Room) BroadcastMessage(sender *Client, message []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()

	for client := range r.Clients {
		if client != sender {
			err := client.Conn.WriteMessage(websocket.TextMessage, message)
			if err != nil {
				log.Println("Error broadcasting to client:", err)
				client.Conn.Close()
				delete(r.Clients, client)
			}
		}
	}
}
