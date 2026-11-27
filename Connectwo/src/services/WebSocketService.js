import { AppState } from 'react-native';
import { getWsUrl } from '../config/config';
import { SessionStore } from './SessionStore';

export const WebSocketService = {
  ws: null,
  currentRoomCode: null,
  isConnected: false,
  isOpponentConnected: false,
  opponentCurrentScreen: 'Room',
  myCurrentScreen: 'Room',
  myIsCreator: false,
  lastError: null,
  listeners: new Set(),
  connectionListeners: new Set(),
  reconnectTimer: null,
  appStateSubscription: null,

  notifyConnection: (connected) => {
    WebSocketService.isConnected = connected;
    WebSocketService.connectionListeners.forEach((cb) => cb(connected));
  },

  addConnectionListener: (cb) => {
    WebSocketService.connectionListeners.add(cb);
  },

  removeConnectionListener: (cb) => {
    WebSocketService.connectionListeners.delete(cb);
  },

  initAppStateListener: () => {
    if (!WebSocketService.appStateSubscription) {
      WebSocketService.appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
        if (nextAppState === 'active' && WebSocketService.currentRoomCode) {
          if (!WebSocketService.ws || WebSocketService.ws.readyState !== WebSocket.OPEN) {
            console.log('App returned to active state. Reconnecting WebSocket to room:', WebSocketService.currentRoomCode);
            WebSocketService.connect(WebSocketService.currentRoomCode);
          }
        }
      });
    }
  },

  connect: (roomCode, onConnectChange) => {
    WebSocketService.initAppStateListener();

    // If already connected OR connecting to the same room, avoid closing and re-opening socket
    if (
      WebSocketService.ws &&
      (WebSocketService.ws.readyState === WebSocket.OPEN || WebSocketService.ws.readyState === WebSocket.CONNECTING) &&
      WebSocketService.currentRoomCode === roomCode
    ) {
      if (onConnectChange && WebSocketService.ws.readyState === WebSocket.OPEN) {
        onConnectChange(true);
      }
      return;
    }

    if (WebSocketService.ws) {
      try {
        WebSocketService.ws.close();
      } catch (err) {}
      WebSocketService.ws = null;
    }

    // Joining a different room: drop the previous room's chat / photos / drawing
    if (WebSocketService.currentRoomCode !== roomCode) {
      SessionStore.reset();
      WebSocketService.lastError = null;
    }

    WebSocketService.currentRoomCode = roomCode;
    WebSocketService.notifyConnection(false);
    const wsUrl = getWsUrl(roomCode);
    console.log('Connecting WebSocket to:', wsUrl);

    try {
      const ws = new WebSocket(wsUrl);
      WebSocketService.ws = ws;

      ws.onopen = () => {
        console.log('WebSocket connected successfully to room:', roomCode);
        if (WebSocketService.reconnectTimer) {
          clearTimeout(WebSocketService.reconnectTimer);
          WebSocketService.reconnectTimer = null;
        }
        WebSocketService.notifyConnection(true);
        if (onConnectChange) onConnectChange(true);

        // Send screen state upon connect if known
        if (WebSocketService.myCurrentScreen) {
          WebSocketService.sendScreenChange(WebSocketService.myCurrentScreen, WebSocketService.myIsCreator);
        }
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type === 'USER_JOINED') {
            WebSocketService.isOpponentConnected = true;
            // Broadcast screen state so joining opponent knows where I am
            if (WebSocketService.myCurrentScreen) {
              WebSocketService.sendScreenChange(WebSocketService.myCurrentScreen, WebSocketService.myIsCreator);
            }
          } else if (data.type === 'USER_LEFT') {
            WebSocketService.isOpponentConnected = false;
            WebSocketService.opponentCurrentScreen = 'Room';
          } else if (data.type === 'ROOM_STATE') {
            WebSocketService.isOpponentConnected = data.userCount === 2;
            if (data.userCount === 2 && WebSocketService.myCurrentScreen) {
              WebSocketService.sendScreenChange(WebSocketService.myCurrentScreen, WebSocketService.myIsCreator);
            }
          } else if (data.type === 'USER_SCREEN_CHANGE') {
            WebSocketService.opponentCurrentScreen = data.screen;
          } else if (data.type === 'error') {
            // Fatal server error (e.g. room is full): stop auto-reconnecting
            WebSocketService.lastError = data.message || 'Connection error';
            WebSocketService.currentRoomCode = null;
            if (WebSocketService.reconnectTimer) {
              clearTimeout(WebSocketService.reconnectTimer);
              WebSocketService.reconnectTimer = null;
            }
          }

          // Record chat / photo / drawing data even if its screen is not mounted
          SessionStore.handleIncoming(data);
        } catch (err) {
          // Ignored, might be raw string
        }

        // Notify all registered listeners
        WebSocketService.listeners.forEach(listener => listener(e));
      };

      ws.onclose = (e) => {
        console.log('WebSocket closed:', e.reason);
        WebSocketService.isOpponentConnected = false;
        WebSocketService.opponentCurrentScreen = 'Room';
        WebSocketService.notifyConnection(false);
        if (onConnectChange) onConnectChange(false);

        // Auto reconnect if room code is still set and not explicitly disconnected
        if (WebSocketService.currentRoomCode && !WebSocketService.reconnectTimer) {
          WebSocketService.reconnectTimer = setTimeout(() => {
            WebSocketService.reconnectTimer = null;
            if (WebSocketService.currentRoomCode) {
              console.log('Attempting automatic WebSocket reconnection...');
              WebSocketService.connect(WebSocketService.currentRoomCode);
            }
          }, 3000);
        }
      };

      ws.onerror = (err) => {
        console.log('WebSocket error:', err.message || err);
      };
    } catch (err) {
      console.log('Failed to create WebSocket instance:', err);
    }
  },

  addListener: (listener) => {
    WebSocketService.listeners.add(listener);
  },

  removeListener: (listener) => {
    WebSocketService.listeners.delete(listener);
  },

  send: (msg) => {
    if (WebSocketService.ws && WebSocketService.ws.readyState === WebSocket.OPEN) {
      WebSocketService.ws.send(msg);
    } else if (
      WebSocketService.currentRoomCode &&
      (!WebSocketService.ws || WebSocketService.ws.readyState === WebSocket.CLOSED)
    ) {
      console.log('WebSocket closed. Attempting reconnect before sending...');
      WebSocketService.connect(WebSocketService.currentRoomCode);
    }
  },

  sendScreenChange: (screenName, isCreator) => {
    WebSocketService.myCurrentScreen = screenName;
    WebSocketService.myIsCreator = isCreator;
    WebSocketService.send(JSON.stringify({
      type: 'USER_SCREEN_CHANGE',
      screen: screenName,
      senderIsCreator: isCreator,
      timestamp: Date.now()
    }));
  },

  disconnect: () => {
    WebSocketService.currentRoomCode = null;
    WebSocketService.opponentCurrentScreen = 'Room';
    WebSocketService.lastError = null;
    if (WebSocketService.reconnectTimer) {
      clearTimeout(WebSocketService.reconnectTimer);
      WebSocketService.reconnectTimer = null;
    }
    if (WebSocketService.ws) {
      try {
        WebSocketService.ws.close();
      } catch (err) {}
      WebSocketService.ws = null;
    }
    WebSocketService.listeners.clear();
    WebSocketService.connectionListeners.clear();
    WebSocketService.isOpponentConnected = false;
    WebSocketService.isConnected = false;
    SessionStore.reset();
  }
};
