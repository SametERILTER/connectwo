import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  StatusBar,
  TextInput,
  Keyboard,
  SafeAreaView,
  FlatList,
  Dimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withDelay,
  cancelAnimation,
  Easing,
  runOnJS
} from 'react-native-reanimated';
import { WebSocketService } from '../services/WebSocketService';
import { SessionStore, useSessionSlice } from '../services/SessionStore';

import TopToast from '../components/TopToast';
import BrutalButton from '../components/BrutalButton';
import BrutalCard from '../components/BrutalCard';

const ACCENT = '#C084FC';

const SCREEN_NAMES = {
  Drawing: 'Drawing',
  Message: 'Chat',
  Photo: 'Photo',
  Pictionary: 'Draw & Guess',
  Room: 'Room'
};

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const EMOJI_LIST = ['❤️', '😂', '🔥', '🎉', '👏', '⭐', '😮', '👍'];

const TYPING_SEND_INTERVAL = 2000; // send "typing" at most every 2s
const TYPING_IDLE_TIMEOUT = 2500; // stop typing after 2.5s without input
const TYPING_RECEIVE_TIMEOUT = 4000; // hide indicator if no update arrives

// Emoji rain particle (runs on the UI thread)
const EmojiParticle = ({ item }) => {
  const translateY = useSharedValue(-60);
  const opacity = useSharedValue(1);
  const translateX = useSharedValue(item.startX);

  useEffect(() => {
    translateY.value = withDelay(
      item.delay,
      withTiming(SCREEN_HEIGHT + 60, { duration: item.duration, easing: Easing.linear })
    );

    translateX.value = withDelay(
      item.delay,
      withSequence(
        withTiming(item.startX + item.sway, { duration: item.duration * 0.5 }),
        withTiming(item.startX - item.sway, { duration: item.duration * 0.5 })
      )
    );

    opacity.value = withDelay(
      item.delay + item.duration * 0.65,
      withTiming(0, { duration: item.duration * 0.35 })
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { translateX: translateX.value }
    ],
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={[styles.emojiParticleItem, animatedStyle]}>
      <Text style={{ fontSize: item.size }}>{item.emoji}</Text>
    </Animated.View>
  );
};

export default function MessageScreen({ route, navigation }) {
  const { roomCode, isCreator } = route.params;
  const messages = useSessionSlice('messages');
  const [message, setMessage] = useState('');
  const [isOpponentConnected, setIsOpponentConnected] = useState(WebSocketService.isOpponentConnected);
  const [opponentTyping, setOpponentTyping] = useState(false);
  const [keyboardPadding, setKeyboardPadding] = useState(0);
  const [showReactionMenu, setShowReactionMenu] = useState(false);
  const [activeReaction, setActiveReaction] = useState(null);
  const [emojiRainParticles, setEmojiRainParticles] = useState([]);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const flatListRef = useRef(null);
  const rainTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const typingStopTimerRef = useRef(null);
  const typingReceiveTimerRef = useRef(null);
  const insets = useSafeAreaInsets();

  const opponentLabel = isCreator ? 'Guest' : 'Host';

  // Animation values
  const menuScale = useSharedValue(0);
  const menuOpacity = useSharedValue(0);

  const emojiScale = useSharedValue(0);
  const emojiOpacity = useSharedValue(0);
  const emojiTranslateY = useSharedValue(0);

  useEffect(() => {
    setIsOpponentConnected(WebSocketService.isOpponentConnected);
    if (roomCode) {
      WebSocketService.connect(roomCode);
    }
    WebSocketService.sendScreenChange('Message', isCreator);

    const handleMessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'CHAT') {
          // The message itself is stored by SessionStore; just hide the typing indicator
          setOpponentTyping(false);
        } else if (data.type === 'TYPING') {
          if (typingReceiveTimerRef.current) clearTimeout(typingReceiveTimerRef.current);
          setOpponentTyping(!!data.isTyping);
          if (data.isTyping) {
            typingReceiveTimerRef.current = setTimeout(() => setOpponentTyping(false), TYPING_RECEIVE_TIMEOUT);
          }
        } else if (data.type === 'REACTION_EXPRESSION') {
          triggerGiantReaction(data.emoji);
        } else if (data.type === 'USER_JOINED') {
          setIsOpponentConnected(true);
          const role = isCreator ? 'Guest' : 'Host';
          setToastMessage(`🎉 ${role} joined the room!`);
          setToastVisible(true);
        } else if (data.type === 'ROOM_STATE' && data.userCount === 2) {
          setIsOpponentConnected(true);
        } else if (data.type === 'USER_LEFT') {
          setIsOpponentConnected(false);
          setOpponentTyping(false);
          const role = isCreator ? 'Guest' : 'Host';
          setToastMessage(`⚠️ ${role} left the room`);
          setToastVisible(true);
        } else if (data.type === 'USER_SCREEN_CHANGE') {
          if (data.senderIsCreator !== isCreator) {
            const roleName = data.senderIsCreator ? 'Host' : 'Guest';
            const modeName = SCREEN_NAMES[data.screen] || data.screen;
            const msg = data.screen === 'Room'
              ? `📌 ${roleName} returned to Room`
              : `🚀 ${roleName} switched to ${modeName}`;
            setToastMessage(msg);
            setToastVisible(true);
          }
        }
      } catch (err) { }
    };

    WebSocketService.addListener(handleMessage);

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      let kbHeight = e.endCoordinates.height;
      if (Platform.OS === 'android') {
        kbHeight = kbHeight - (insets.bottom || 0);
      }
      setKeyboardPadding(kbHeight + 64);
      setShowReactionMenu(false);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardPadding(0);
    });

    return () => {
      WebSocketService.removeListener(handleMessage);
      WebSocketService.send(JSON.stringify({ type: 'TYPING', isTyping: false }));
      WebSocketService.sendScreenChange('Room', isCreator);
      showSub.remove();
      hideSub.remove();
      if (rainTimeoutRef.current) clearTimeout(rainTimeoutRef.current);
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
      if (typingReceiveTimerRef.current) clearTimeout(typingReceiveTimerRef.current);
    };
  }, [insets.bottom]);

  // Rain of small emojis from the top of the screen
  const triggerEmojiRain = (emoji) => {
    if (rainTimeoutRef.current) {
      clearTimeout(rainTimeoutRef.current);
    }

    const particleCount = 30;
    let maxTotalDuration = 0;

    const particles = Array.from({ length: particleCount }).map(() => {
      const startX = Math.random() * (SCREEN_WIDTH - 45);
      const duration = Math.floor(Math.random() * 600) + 1600; // 1.6s - 2.2s
      const delay = Math.floor(Math.random() * 650); // 0ms - 650ms
      if (delay + duration > maxTotalDuration) {
        maxTotalDuration = delay + duration;
      }
      return {
        id: Math.random().toString(),
        emoji: emoji || '❤️',
        startX,
        size: Math.floor(Math.random() * 20) + 24, // 24px - 44px
        duration,
        delay,
        sway: (Math.random() - 0.5) * 44,
      };
    });

    setEmojiRainParticles(particles);

    rainTimeoutRef.current = setTimeout(() => {
      setEmojiRainParticles([]);
    }, maxTotalDuration + 100);
  };

  // Big emoji in the middle of the screen + emoji rain behind it
  const triggerGiantReaction = (emoji) => {
    triggerEmojiRain(emoji);
    setActiveReaction({ emoji, key: Date.now() + Math.random() });
  };

  useEffect(() => {
    if (!activeReaction) return;

    cancelAnimation(emojiScale);
    cancelAnimation(emojiOpacity);
    cancelAnimation(emojiTranslateY);

    emojiScale.value = 0.2;
    emojiOpacity.value = 1;
    emojiTranslateY.value = 0;

    emojiScale.value = withSequence(
      withTiming(1.25, { duration: 220 }),
      withTiming(1.0, { duration: 150 })
    );

    emojiOpacity.value = withDelay(
      1200,
      withTiming(0, { duration: 500 }, (finished) => {
        if (finished) {
          runOnJS(setActiveReaction)(null);
        }
      })
    );
  }, [activeReaction]);

  const toggleReactionMenu = () => {
    if (!showReactionMenu) {
      setShowReactionMenu(true);
      menuScale.value = withTiming(1, { duration: 200 });
      menuOpacity.value = withTiming(1, { duration: 200 });
    } else {
      menuScale.value = withTiming(0, { duration: 150 });
      menuOpacity.value = withTiming(0, { duration: 150 }, (finished) => {
        if (finished) {
          runOnJS(setShowReactionMenu)(false);
        }
      });
    }
  };

  const sendReaction = (emoji) => {
    toggleReactionMenu();
    triggerGiantReaction(emoji);

    WebSocketService.send(JSON.stringify({
      type: 'REACTION_EXPRESSION',
      emoji,
      senderIsCreator: isCreator,
      timestamp: Date.now()
    }));
  };

  const sendTyping = (isTyping) => {
    WebSocketService.send(JSON.stringify({ type: 'TYPING', isTyping }));
  };

  const handleChangeText = (text) => {
    setMessage(text);

    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);

    if (text.trim().length === 0) {
      lastTypingSentRef.current = 0;
      sendTyping(false);
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentRef.current > TYPING_SEND_INTERVAL) {
      lastTypingSentRef.current = now;
      sendTyping(true);
    }

    typingStopTimerRef.current = setTimeout(() => {
      lastTypingSentRef.current = 0;
      sendTyping(false);
    }, TYPING_IDLE_TIMEOUT);
  };

  const sendMessage = () => {
    if (message.trim() === '') return;

    const newMessage = {
      type: 'CHAT',
      id: Math.random().toString(),
      text: message.trim(),
      timestamp: Date.now(),
    };

    SessionStore.addMessage({ ...newMessage, isMe: true });
    WebSocketService.send(JSON.stringify(newMessage));

    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    lastTypingSentRef.current = 0;
    sendTyping(false);
    setMessage('');
  };

  const animatedMenuStyle = useAnimatedStyle(() => ({
    transform: [{ scale: menuScale.value }],
    opacity: menuOpacity.value,
  }));

  const animatedEmojiStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: emojiScale.value },
      { translateY: emojiTranslateY.value }
    ],
    opacity: emojiOpacity.value,
  }));

  const formatTime = (ts) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const renderItem = ({ item }) => {
    const isMe = item.isMe;
    return (
      <View style={[styles.messageWrapper, isMe ? styles.messageWrapperRight : styles.messageWrapperLeft]}>
        <BrutalCard
          backgroundColor={isMe ? '#18181B' : '#27272A'}
          borderColor={isMe ? '#FACC15' : '#52525B'}
          shadowColor={isMe ? '#854D0E' : '#3F3F46'}
          borderRadius={14}
          offset={3}
          style={styles.messageBubbleWrap}
          contentStyle={styles.messageBubble}
        >
          <Text style={[styles.messageText, isMe ? styles.messageTextRight : styles.messageTextLeft]}>
            {item.text}
          </Text>
          <Text style={[styles.messageTime, isMe ? styles.messageTimeRight : styles.messageTimeLeft]}>
            {formatTime(item.timestamp)}
          </Text>
        </BrutalCard>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopToast
        message={toastMessage}
        visible={toastVisible}
        onDismiss={() => setToastVisible(false)}
      />
      <View style={[styles.container, { paddingBottom: keyboardPadding }]}>
        {/* Header */}
        <View style={styles.header}>
          <BrutalButton
            onPress={() => navigation.goBack()}
            backgroundColor="#18181B"
            borderColor="#52525B"
            shadowColor="#3F3F46"
            borderRadius={10}
            offset={3}
            contentStyle={styles.backButton}
          >
            <Ionicons name="arrow-back" size={20} color="#E4E4E7" />
          </BrutalButton>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Chat</Text>
          </View>
          <View style={styles.headerRight}>
            <View style={[styles.statusDot, { backgroundColor: isOpponentConnected ? '#10B981' : '#F59E0B' }]} />
          </View>
        </View>

        {/* Messages */}
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.messagesContainer}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No messages yet.</Text>
              <Text style={styles.emptySubText}>Be the first to send a message!</Text>
            </View>
          }
        />

        {/* Typing indicator (fixed height so the layout never jumps) */}
        <View style={styles.typingSlot}>
          {opponentTyping && (
            <Text style={styles.typingText}>{opponentLabel} is typing...</Text>
          )}
        </View>

        {/* Message input */}
        <View style={styles.inputWrapper}>
          <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <TouchableOpacity style={styles.plusButton} onPress={toggleReactionMenu} activeOpacity={0.8}>
              <Ionicons
                name={showReactionMenu ? "close-circle" : "add-circle"}
                size={34}
                color={showReactionMenu ? "#EF4444" : ACCENT}
              />
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Type a message..."
              placeholderTextColor="#71717A"
              value={message}
              onChangeText={handleChangeText}
              multiline
              maxLength={500}
              onFocus={() => setShowReactionMenu(false)}
            />

            <BrutalButton
              onPress={sendMessage}
              disabled={message.trim().length === 0}
              backgroundColor={ACCENT}
              borderColor="#000000"
              shadowColor="#581C87"
              borderRadius={12}
              offset={3}
              style={{ marginLeft: 8 }}
              contentStyle={styles.sendButton}
            >
              <Text style={styles.sendButtonText}>Send</Text>
            </BrutalButton>
          </View>
        </View>
      </View>

      {/* Reaction menu: absolutely positioned, never part of the input layout */}
      {showReactionMenu && (
        <Animated.View
          style={[
            styles.reactionMenuWrap,
            { bottom: keyboardPadding + Math.max(insets.bottom, 12) + 64 },
            animatedMenuStyle,
          ]}
        >
          <BrutalCard
            backgroundColor="#18181B"
            borderColor={ACCENT}
            shadowColor="#581C87"
            borderRadius={14}
            offset={4}
            contentStyle={styles.reactionMenuContent}
          >
            {EMOJI_LIST.map((emoji, index) => (
              <TouchableOpacity
                key={index}
                style={styles.emojiBtn}
                onPress={() => sendReaction(emoji)}
                activeOpacity={0.7}
              >
                <Text style={styles.emojiBtnText}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </BrutalCard>
        </Animated.View>
      )}

      {/* Small emojis falling from the top of the screen (behind the big one) */}
      {emojiRainParticles.length > 0 && (
        <View style={styles.rainOverlayContainer} pointerEvents="none">
          {emojiRainParticles.map((particle) => (
            <EmojiParticle key={particle.id} item={particle} />
          ))}
        </View>
      )}

      {/* Big emoji in the center of the visible area */}
      {activeReaction && (
        <View style={[styles.overlayContainer, { bottom: keyboardPadding }]} pointerEvents="none">
          <Animated.View style={[styles.giantEmojiBox, animatedEmojiStyle]}>
            <Text style={styles.giantEmojiText}>{activeReaction.emoji}</Text>
          </Animated.View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#121212',
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 8,
    paddingBottom: 12,
    backgroundColor: '#18181B',
    borderBottomWidth: 3,
    borderBottomColor: ACCENT,
  },
  backButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 20,
    letterSpacing: 1,
  },
  headerRight: {
    padding: 6,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#000000',
  },
  messagesContainer: {
    padding: 16,
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
  },
  emptyText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 18,
    marginBottom: 8,
  },
  emptySubText: {
    fontFamily: 'BitcountSingle_400Regular',
    color: '#71717A',
    fontSize: 14,
  },
  messageWrapper: {
    width: '100%',
    marginBottom: 10,
    flexDirection: 'row',
  },
  messageWrapperRight: {
    justifyContent: 'flex-end',
  },
  messageWrapperLeft: {
    justifyContent: 'flex-start',
  },
  messageBubbleWrap: {
    maxWidth: '82%',
  },
  messageBubble: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  messageText: {
    fontFamily: 'BitcountSingle_500Medium',
    fontSize: 16,
    lineHeight: 22,
  },
  messageTextRight: {
    color: '#FFFFFF',
  },
  messageTextLeft: {
    color: '#E4E4E7',
  },
  messageTime: {
    fontFamily: 'BitcountSingle_400Regular',
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  messageTimeRight: {
    color: '#FACC15',
    opacity: 0.8,
  },
  messageTimeLeft: {
    color: '#A1A1AA',
  },
  typingSlot: {
    height: 22,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  typingText: {
    fontFamily: 'BitcountSingle_500Medium',
    color: ACCENT,
    fontSize: 13,
  },
  inputWrapper: {
    position: 'relative',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: '#121212',
  },
  plusButton: {
    paddingRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    fontFamily: 'BitcountSingle_500Medium',
    fontSize: 16,
    borderRadius: 12,
    borderWidth: 2.5,
    borderColor: '#52525B',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
    minHeight: 44,
    maxHeight: 100,
  },
  sendButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    height: 42,
  },
  sendButtonText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#121212',
    fontSize: 15,
  },
  reactionMenuWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 1000,
    elevation: 1000,
  },
  reactionMenuContent: {
    flexDirection: 'row',
    padding: 8,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  emojiBtn: {
    padding: 6,
  },
  emojiBtnText: {
    fontSize: 26,
  },
  rainOverlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 998,
    elevation: 998,
    overflow: 'hidden',
  },
  overlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
    elevation: 999,
  },
  giantEmojiBox: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  giantEmojiText: {
    fontSize: 130,
  },
  emojiParticleItem: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
