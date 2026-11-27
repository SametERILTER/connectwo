package main

import (
	"log"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const writeWait = 10 * time.Second

// Client represents a single websocket connection
type Client struct {
	Conn     *websocket.Conn
	RoomCode string
	writeMu  sync.Mutex // gorilla/websocket allows only one concurrent writer per connection
}

// WriteText sends a text message; safe to call from multiple goroutines.
func (c *Client) WriteText(message []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
	return c.Conn.WriteMessage(websocket.TextMessage, message)
}

// Room represents a room containing up to 2 clients
type Room struct {
	Clients      map[*Client]bool
	mu           sync.Mutex  // For thread-safe operations on the room
	cleanupTimer *time.Timer // Grace period timer to delete room if empty for too long
}

// Count returns the number of connected clients (thread-safe).
func (r *Room) Count() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return len(r.Clients)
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
	// Cancel cleanup timer if room is being re-joined before grace period expires
	if room.cleanupTimer != nil {
		room.cleanupTimer.Stop()
		room.cleanupTimer = nil
		log.Printf("Cleanup timer cancelled for room %s (client joined)\n", code)
	}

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

		if isEmpty {
			// Stop existing timer if any
			if room.cleanupTimer != nil {
				room.cleanupTimer.Stop()
			}
			// Set 60s grace period before deleting empty room
			room.cleanupTimer = time.AfterFunc(60*time.Second, func() {
				m.mu.Lock()
				defer m.mu.Unlock()
				r, stillExists := m.Rooms[code]
				if stillExists {
					r.mu.Lock()
					if len(r.Clients) == 0 {
						delete(m.Rooms, code)
						log.Printf("Room %s grace period expired and has been deleted.\n", code)
					}
					r.mu.Unlock()
				}
			})
			log.Printf("Room %s is empty. Grace period (60s) started.\n", code)
		}
		room.mu.Unlock()
	}
}

// BroadcastMessage sends a message to all clients in the room EXCEPT the sender
func (r *Room) BroadcastMessage(sender *Client, message []byte) {
	r.mu.Lock()
	defer r.mu.Unlock()

	for client := range r.Clients {
		if client != sender {
			if err := client.WriteText(message); err != nil {
				log.Println("Error broadcasting to client:", err)
				client.Conn.Close()
				delete(r.Clients, client)
			}
		}
	}
}
