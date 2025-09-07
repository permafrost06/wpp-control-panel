package main

import (
	"encoding/json"
	"log"
	"net/http"

	"golang.org/x/net/websocket"
)

type WSHub struct {
	clients    map[*websocket.Conn]bool
	register   chan *websocket.Conn
	unregister chan *websocket.Conn
	broadcast  chan []byte
}

func newWSHub() *WSHub {
	return &WSHub{
		clients:    make(map[*websocket.Conn]bool),
		register:   make(chan *websocket.Conn),
		unregister: make(chan *websocket.Conn),
		broadcast:  make(chan []byte),
	}
}

func (h *WSHub) run() {
	for {
		select {
		case conn := <-h.register:
			h.clients[conn] = true
			log.Println("WebSocket client connected")

		case conn := <-h.unregister:
			if _, ok := h.clients[conn]; ok {
				delete(h.clients, conn)
				conn.Close()
				log.Println("WebSocket client disconnected")
			}

		case message := <-h.broadcast:
			for conn := range h.clients {
				if err := websocket.Message.Send(conn, string(message)); err != nil {
					delete(h.clients, conn)
					conn.Close()
					log.Printf("WebSocket send error: %v", err)
				}
			}
		}
	}
}

func (h *WSHub) broadcastMessage(msgType string, data interface{}) {
	message := WSMessage{
		Type: msgType,
		Data: data,
	}

	jsonData, err := json.Marshal(message)
	if err != nil {
		log.Printf("Error marshaling WebSocket message: %v", err)
		return
	}

	h.broadcast <- jsonData
}

var wsHub *WSHub

func wsHandler(ws *websocket.Conn) {
	defer func() {
		wsHub.unregister <- ws
	}()

	// Get token from URL query parameter
	token := ws.Request().URL.Query().Get("token")
	if token == "" {
		log.Println("WebSocket connection refused: no token provided")
		return
	}

	_, err := validateToken(token)
	if err != nil {
		log.Printf("WebSocket connection refused: invalid token - %v", err)
		return
	}

	wsHub.register <- ws

	// Keep connection alive
	for {
		var msg string
		if err := websocket.Message.Receive(ws, &msg); err != nil {
			break
		}
	}
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	// Add CORS headers
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "*")

	if r.Method == "OPTIONS" {
		w.WriteHeader(http.StatusOK)
		return
	}

	server := websocket.Server{Handler: wsHandler}
	server.ServeHTTP(w, r)
}
