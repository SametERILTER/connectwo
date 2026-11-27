package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func resetManager() {
	Manager.mu.Lock()
	defer Manager.mu.Unlock()
	for _, r := range Manager.Rooms {
		r.mu.Lock()
		if r.cleanupTimer != nil {
			r.cleanupTimer.Stop()
		}
		r.mu.Unlock()
	}
	Manager.Rooms = make(map[string]*Room)
}

func TestJoinRoomCapacityAndLeave(t *testing.T) {
	resetManager()

	c1 := &Client{RoomCode: "TEST1"}
	c2 := &Client{RoomCode: "TEST1"}
	c3 := &Client{RoomCode: "TEST1"}

	r1 := Manager.JoinRoom("TEST1", c1)
	if r1 == nil || r1.Count() != 1 {
		t.Fatalf("expected 1 client in room, got %v", r1)
	}

	r2 := Manager.JoinRoom("TEST1", c2)
	if r2 != r1 || r1.Count() != 2 {
		t.Fatalf("expected 2 clients in room, got count=%d", r1.Count())
	}

	// 3rd client must be rejected
	if r3 := Manager.JoinRoom("TEST1", c3); r3 != nil {
		t.Fatalf("expected nil when room is full, got %v", r3)
	}

	// Leaving starts grace period; rejoining cancels it
	Manager.LeaveRoom("TEST1", c1)
	Manager.LeaveRoom("TEST1", c2)
	if r1.Count() != 0 {
		t.Fatalf("expected 0 clients after leave, got %d", r1.Count())
	}

	rRejoin := Manager.JoinRoom("TEST1", c1)
	if rRejoin == nil || rRejoin.Count() != 1 {
		t.Fatalf("expected client to rejoin during grace period")
	}
}

func TestWebSocketRelayAndFullRoomError(t *testing.T) {
	resetManager()

	srv := httptest.NewServer(http.HandlerFunc(handleWebSocket))
	defer srv.Close()

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/ws/ROOM9"

	conn1, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("client 1 dial failed: %v", err)
	}
	defer conn1.Close()

	// Client 1 receives ROOM_STATE userCount=1
	_, msg, err := conn1.ReadMessage()
	if err != nil {
		t.Fatalf("client 1 read failed: %v", err)
	}
	var state1 map[string]interface{}
	if err := json.Unmarshal(msg, &state1); err != nil || state1["type"] != "ROOM_STATE" || state1["userCount"] != float64(1) {
		t.Fatalf("unexpected initial state for client 1: %s", string(msg))
	}

	conn2, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("client 2 dial failed: %v", err)
	}
	defer conn2.Close()

	// Client 2 receives ROOM_STATE userCount=2
	_, msg2, err := conn2.ReadMessage()
	if err != nil {
		t.Fatalf("client 2 read failed: %v", err)
	}
	var state2 map[string]interface{}
	if err := json.Unmarshal(msg2, &state2); err != nil || state2["userCount"] != float64(2) {
		t.Fatalf("unexpected state for client 2: %s", string(msg2))
	}

	// Client 1 receives USER_JOINED + updated ROOM_STATE
	_, joinedMsg, err := conn1.ReadMessage()
	if err != nil || !strings.Contains(string(joinedMsg), "USER_JOINED") {
		t.Fatalf("expected USER_JOINED on client 1, got %s (%v)", string(joinedMsg), err)
	}
	_, _, _ = conn1.ReadMessage() // ROOM_STATE userCount=2

	// Relay check: client 1 sends chat -> client 2 receives it
	payload := `{"type":"CHAT","text":"hello"}`
	if err := conn1.WriteMessage(websocket.TextMessage, []byte(payload)); err != nil {
		t.Fatalf("client 1 write failed: %v", err)
	}
	conn2.SetReadDeadline(time.Now().Add(2 * time.Second))
	_, relayed, err := conn2.ReadMessage()
	if err != nil || string(relayed) != payload {
		t.Fatalf("expected relayed payload %s, got %s (%v)", payload, string(relayed), err)
	}

	// 3rd client receives "Room is full" error
	conn3, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("client 3 dial failed: %v", err)
	}
	defer conn3.Close()
	_, errMsg, err := conn3.ReadMessage()
	if err != nil || !strings.Contains(string(errMsg), "Room is full") {
		t.Fatalf("expected Room is full error, got %s (%v)", string(errMsg), err)
	}
}
