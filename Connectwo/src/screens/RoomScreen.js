import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform, StatusBar, Modal, BackHandler } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSequence, withDelay } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import TopToast from '../components/TopToast';
import BrutalButton from '../components/BrutalButton';
import BrutalCard from '../components/BrutalCard';
import { WebSocketService } from '../services/WebSocketService';

const MODE_ACCENTS = {
  Drawing: '#FACC15',
  Message: '#C084FC',
  Photo: '#34D399',
  Pictionary: '#F472B6',
};

const SCREEN_NAMES = {
  Drawing: 'Drawing',
  Message: 'Chat',
  Photo: 'Photo',
  Pictionary: 'Draw & Guess',
  Room: 'Lobby'
};

export default function RoomScreen({ route, navigation }) {
  const { roomCode, isCreator } = route.params;
  const [isServerConnected, setIsServerConnected] = useState(WebSocketService.isConnected);
  const [isOpponentConnected, setIsOpponentConnected] = useState(false);
  const [opponentScreen, setOpponentScreen] = useState(WebSocketService.opponentCurrentScreen || 'Room');
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [toastIcon, setToastIcon] = useState(null);
  const [showExitModal, setShowExitModal] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const flashOpacity = useSharedValue(0);
  const modalScale = useSharedValue(0.8);

  useFocusEffect(
    useCallback(() => {
      WebSocketService.sendScreenChange('Room', isCreator);
      if (WebSocketService.opponentCurrentScreen) {
        setOpponentScreen(WebSocketService.opponentCurrentScreen);
      }
    }, [isCreator])
  );

  useEffect(() => {
    setIsServerConnected(WebSocketService.isConnected);
    setIsOpponentConnected(WebSocketService.isOpponentConnected);
    setOpponentScreen(WebSocketService.opponentCurrentScreen || 'Room');
    WebSocketService.addConnectionListener(setIsServerConnected);
    WebSocketService.connect(roomCode);

    const handleMessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'error') {
          // e.g. "Room is full": WebSocketService already stopped auto-reconnecting
          setErrorMessage(data.message || 'Connection error');
        } else if (data.type === 'USER_JOINED') {
          setIsOpponentConnected(true);
          const opponentRole = isCreator ? 'Guest' : 'Host';
          setToastMessage(`🎉 ${opponentRole} joined the room!`);
          setToastVisible(true);
        } else if (data.type === 'ROOM_STATE' && data.userCount === 2) {
          setIsOpponentConnected(true);
        } else if (data.type === 'USER_LEFT') {
          setIsOpponentConnected(false);
          setOpponentScreen('Room');
          const opponentRole = isCreator ? 'Guest' : 'Host';
          setToastMessage(`⚠️ ${opponentRole} left the room`);
          setToastVisible(true);
        } else if (data.type === 'USER_SCREEN_CHANGE') {
          if (data.senderIsCreator !== isCreator) {
            setOpponentScreen(data.screen);
            const roleName = data.senderIsCreator ? 'Host' : 'Guest';
            const modeName = SCREEN_NAMES[data.screen] || data.screen;
            const msg = data.screen === 'Room'
              ? `${roleName} returned to Lobby`
              : `${roleName} switched to ${modeName}`;
            setToastMessage(msg);
            setToastVisible(true);
          }
        }
      } catch (err) { }
    };

    WebSocketService.addListener(handleMessage);

    return () => {
      WebSocketService.removeListener(handleMessage);
      WebSocketService.removeConnectionListener(setIsServerConnected);
    };
  }, [roomCode, isCreator]);

  useEffect(() => {
    if (isCreator && isOpponentConnected) {
      flashOpacity.value = withSequence(
        withTiming(1, { duration: 300 }),
        withDelay(1800, withTiming(0, { duration: 500 }))
      );
    }
  }, [isOpponentConnected, isCreator]);

  const animatedFlashStyle = useAnimatedStyle(() => {
    return {
      opacity: flashOpacity.value,
      display: flashOpacity.value === 0 ? 'none' : 'flex',
    };
  });

  const animatedModalStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: modalScale.value }],
    };
  });

  const handleCopyRoomCode = async () => {
    try {
      await Clipboard.setStringAsync(roomCode);
      setToastIcon('copy-outline');
      setToastMessage(`Room Code Copied: ${roomCode}`);
      setToastVisible(true);
    } catch (err) {}
  };

  const handleNavigate = (screen) => {
    navigation.navigate(screen, { roomCode, isCreator });
  };

  const handleBackPress = () => {
    setShowExitModal(true);
    modalScale.value = 0.8;
    modalScale.value = withTiming(1, { duration: 250 });
  };

  useFocusEffect(
    useCallback(() => {
      const backAction = () => {
        handleBackPress();
        return true; // Cancel default back action only while RoomScreen is focused
      };

      const backHandler = BackHandler.addEventListener(
        'hardwareBackPress',
        backAction
      );

      return () => backHandler.remove();
    }, [])
  );

  const renderGridBox = (screenKey, title) => {
    const isHere = isOpponentConnected && opponentScreen === screenKey;
    const opponentLabel = isCreator ? 'Guest' : 'Host';
    const accent = isHere ? '#10B981' : (MODE_ACCENTS[screenKey] || '#FACC15');

    return (
      <BrutalButton
        onPress={() => handleNavigate(screenKey)}
        backgroundColor={isHere ? '#064E3B' : '#18181B'}
        borderColor={accent}
        shadowColor={accent}
        borderRadius={16}
        offset={5}
        style={styles.gridBoxWrapper}
        contentStyle={styles.gridBoxContent}
      >
        {isHere && (
          <View style={styles.activeUserBadgeTopLeft}>
            <View style={styles.activeUserDot} />
            <Text style={styles.activeUserBadgeText}>{opponentLabel}</Text>
          </View>
        )}
        <View style={styles.boxHeader}>
          <Text style={[styles.boxArrow, { color: accent }]}>↗</Text>
        </View>
        <Text style={[styles.boxText, { color: accent }]}>{title}</Text>
      </BrutalButton>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopToast
        message={toastMessage}
        visible={toastVisible}
        icon={toastIcon}
        onDismiss={() => {
          setToastVisible(false);
          setToastIcon(null);
        }}
      />
      <View style={styles.container}>
        <View style={styles.header}>
          <Animated.View style={[styles.headerFlash, animatedFlashStyle]} pointerEvents="none" />
          <BrutalButton
            onPress={handleBackPress}
            backgroundColor="#18181B"
            borderColor="#52525B"
            shadowColor="#3F3F46"
            borderRadius={10}
            offset={3}
            contentStyle={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Leave</Text>
          </BrutalButton>
          <View style={styles.headerRight}>
            {!isServerConnected ? (
              <Text style={styles.connectingText}>Connecting...</Text>
            ) : isOpponentConnected ? (
              <Text style={styles.participantText}>1 Guest Joined</Text>
            ) : (
              <Text style={styles.waitingText}>Waiting...</Text>
            )}
          </View>
        </View>

        <View style={styles.content}>
          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerSubtitle}>{isCreator ? 'Host' : 'Guest'}</Text>
            <BrutalButton
              onPress={handleCopyRoomCode}
              backgroundColor="#18181B"
              borderColor="#FACC15"
              shadowColor="#FACC15"
              borderRadius={12}
              offset={4}
              contentStyle={styles.copyCodeContainer}
            >
              <Text style={styles.headerTitle}>Room: {roomCode}</Text>
              <Ionicons name="copy-outline" size={20} color="#FACC15" style={{ marginLeft: 8 }} />
            </BrutalButton>
          </View>

          <View style={styles.grid}>
            {renderGridBox('Drawing', 'Drawing')}
            {renderGridBox('Message', 'Message')}
            {renderGridBox('Photo', 'Photo')}
            {renderGridBox('Pictionary', 'Draw & Guess')}
          </View>
        </View>

        <Modal
          visible={showExitModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowExitModal(false)}
        >
          <View style={styles.modalOverlay}>
            <Animated.View style={[styles.modalWrap, animatedModalStyle]}>
              <BrutalCard
                backgroundColor="#18181B"
                borderColor="#FACC15"
                shadowColor="#854D0E"
                borderRadius={16}
                offset={6}
                contentStyle={styles.modalBox}
              >
              <Text style={styles.modalTitle}>Leave Room</Text>
              <Text style={styles.modalText}>
                Are you sure you want to leave the room? {isCreator ? 'Since you are the host, the room will be closed.' : ''}
              </Text>
              <View style={styles.modalButtons}>
                <BrutalButton
                  onPress={() => setShowExitModal(false)}
                  backgroundColor="#27272A"
                  borderColor="#52525B"
                  shadowColor="#3F3F46"
                  borderRadius={12}
                  offset={4}
                  style={{ flex: 1 }}
                  contentStyle={styles.modalCancelButton}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </BrutalButton>
                <BrutalButton
                  onPress={() => { setShowExitModal(false); WebSocketService.disconnect(); navigation.goBack(); }}
                  backgroundColor="#EF4444"
                  borderColor="#000000"
                  shadowColor="#7F1D1D"
                  borderRadius={12}
                  offset={4}
                  style={{ flex: 1 }}
                  contentStyle={styles.modalConfirmButton}
                >
                  <Text style={styles.modalConfirmText}>Yes, Leave</Text>
                </BrutalButton>
              </View>
              </BrutalCard>
            </Animated.View>
          </View>
        </Modal>

        <Modal
          visible={!!errorMessage}
          transparent={true}
          animationType="fade"
          onRequestClose={() => { WebSocketService.disconnect(); navigation.goBack(); }}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalWrap}>
              <BrutalCard
                backgroundColor="#18181B"
                borderColor="#EF4444"
                shadowColor="#7F1D1D"
                borderRadius={16}
                offset={6}
                contentStyle={styles.modalBox}
              >
                <Text style={styles.modalTitle}>{errorMessage === 'Room is full' ? 'Room Is Full' : 'Connection Error'}</Text>
                <Text style={styles.modalText}>
                  {errorMessage === 'Room is full'
                    ? 'This room already has two players. Try another room code.'
                    : errorMessage}
                </Text>
                <BrutalButton
                  onPress={() => { WebSocketService.disconnect(); navigation.goBack(); }}
                  backgroundColor="#EF4444"
                  borderColor="#000000"
                  shadowColor="#7F1D1D"
                  borderRadius={12}
                  offset={4}
                  style={{ width: '100%' }}
                  contentStyle={styles.modalConfirmButton}
                >
                  <Text style={styles.modalConfirmText}>OK</Text>
                </BrutalButton>
              </BrutalCard>
            </View>
          </View>
        </Modal>
      </View>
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
    backgroundColor: '#121212',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    paddingBottom: 16,
    backgroundColor: 'transparent',
    borderBottomWidth: 3,
    borderBottomColor: '#FACC15',
    overflow: 'hidden',
  },
  headerFlash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 185, 129, 0.4)',
  },
  headerRight: {
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 8,
  },
  participantText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#10B981',
    fontSize: 14,
  },
  connectingText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FACC15',
    fontSize: 14,
  },
  waitingText: {
    fontFamily: 'BitcountSingle_400Regular',
    color: '#A1A1AA',
    fontSize: 14,
  },
  backButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  backButtonText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 15,
  },
  headerTitleContainer: {
    alignItems: 'flex-start',
    width: '100%',
    maxWidth: 500,
    marginBottom: 48,
  },
  headerSubtitle: {
    fontFamily: 'BitcountSingle_700Bold',
    fontSize: 48,
    color: '#FFFFFF',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  headerTitle: {
    fontFamily: 'BitcountSingle_600SemiBold',
    fontSize: 24,
    color: '#FACC15',
    letterSpacing: 1,
  },
  copyCodeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 4,
  },
  content: {
    flex: 1,
    padding: 24,
    paddingTop: 64,
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  grid: {
    width: '100%',
    maxWidth: 500, // Tabletlerde çok esnememesi için
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 16,
  },
  gridBoxWrapper: {
    width: '47%',
  },
  gridBoxContent: {
    width: '100%',
    aspectRatio: 1,
    padding: 18,
    alignItems: 'stretch',
    justifyContent: 'space-between',
  },
  boxHeader: {
    alignItems: 'flex-end',
  },
  boxArrow: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FACC15',
    fontSize: 48,
  },
  activeBoxArrow: {
    color: '#10B981',
  },
  boxText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FACC15',
    fontSize: 22,
  },
  activeBoxText: {
    color: '#10B981',
  },
  activeUserBadgeTopLeft: {
    position: 'absolute',
    top: 14,
    left: 14,
    zIndex: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  activeUserDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    marginRight: 4,
  },
  activeUserBadgeText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#000000',
    fontSize: 11,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalWrap: {
    width: '100%',
    maxWidth: 400,
  },
  modalBox: {
    padding: 28,
    alignItems: 'center',
  },
  modalTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 28,
    marginBottom: 16,
  },
  modalText: {
    fontFamily: 'BitcountSingle_500Medium',
    color: '#A1A1AA',
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 32,
    lineHeight: 24,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 16,
    width: '100%',
  },
  modalCancelButton: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalCancelText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FFFFFF',
    fontSize: 16,
  },
  modalConfirmButton: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalConfirmText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 16,
  }
});
