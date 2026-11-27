import { useSyncExternalStore } from 'react';

/**
 * In-memory session store shared by all screens of the current room.
 * Incoming socket data (chat, photos, drawing strokes) is recorded here even
 * while the related screen is not mounted, so switching modes keeps the state.
 * The store is reset when the room changes or the user leaves the room.
 */
let state = { messages: [], photos: [], paths: [] };
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());
const setState = (patch) => {
  state = { ...state, ...patch };
  emit();
};
const randomId = () => Math.random().toString(36).slice(2);

export const SessionStore = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getState: () => state,

  reset() {
    if (state.messages.length || state.photos.length || state.paths.length) {
      setState({ messages: [], photos: [], paths: [] });
    }
  },

  addMessage(message) {
    setState({ messages: [...state.messages, message] });
  },

  addPhoto(photo) {
    setState({ photos: [...state.photos, photo] });
  },

  addPath(path) {
    setState({ paths: [...state.paths, path] });
  },

  removePaths(ids) {
    const idSet = new Set(ids);
    setState({ paths: state.paths.filter((p) => !idSet.has(p.id)) });
  },

  clearPaths() {
    setState({ paths: [] });
  },

  /** Called by WebSocketService for every parsed incoming message. */
  handleIncoming(data) {
    switch (data.type) {
      case 'CHAT':
        SessionStore.addMessage({
          id: data.id || randomId(),
          text: data.text,
          isMe: false,
          timestamp: data.timestamp || Date.now(),
        });
        break;
      case 'PHOTO_SHARE':
        SessionStore.addPhoto({
          id: data.id || randomId(),
          uri: data.image,
          sender: data.senderIsCreator ? 'Host' : 'Guest',
          isMe: false,
          timestamp: data.timestamp || Date.now(),
        });
        break;
      case 'END_DRAWING':
        SessionStore.addPath({
          id: data.id || randomId(),
          path: data.path,
          color: data.color || '#FACC15',
          width: data.width || 4,
          mine: false,
        });
        break;
      case 'CLEAR':
        SessionStore.clearPaths();
        break;
      case 'UNDO':
        SessionStore.removePaths(data.id ? [data.id] : []);
        break;
      case 'ERASE':
        SessionStore.removePaths(Array.isArray(data.ids) ? data.ids : []);
        break;
      default:
        break;
    }
  },
};

export function useSessionSlice(key) {
  return useSyncExternalStore(SessionStore.subscribe, () => state[key]);
}
