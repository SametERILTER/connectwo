import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Platform,
  StatusBar,
  FlatList,
  Image,
  Modal,
  ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSequence,
  withDelay,
  FadeInDown,
  Easing,
  runOnJS
} from 'react-native-reanimated';
import TopToast from '../components/TopToast';
import BrutalButton from '../components/BrutalButton';
import BrutalCard from '../components/BrutalCard';
import { WebSocketService } from '../services/WebSocketService';
import { SessionStore, useSessionSlice } from '../services/SessionStore';

const ACCENT = '#34D399';

// Photos are sent as base64 text over the WebSocket, so keep them small.
const MAX_PHOTO_WIDTH = 720;
const PHOTO_QUALITY = 0.5;
const MAX_PHOTO_CHARS = 1500000; // ~1.1 MB of image data; the server limit is 3 MB

const SCREEN_NAMES = {
  Drawing: 'Drawing',
  Message: 'Chat',
  Photo: 'Photo',
  Pictionary: 'Draw & Guess',
  Room: 'Room'
};

export default function PhotoScreen({ route, navigation }) {
  const { roomCode, isCreator } = route.params;
  const insets = useSafeAreaInsets();

  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState('back');
  const [activeTab, setActiveTab] = useState('feed'); // default tab: 'feed'
  const photos = useSessionSlice('photos');
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [flyingUri, setFlyingUri] = useState(null);
  const [isOpponentConnected, setIsOpponentConnected] = useState(WebSocketService.isOpponentConnected);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  const cameraRef = useRef(null);
  const flatListRef = useRef(null);
  const flashOpacity = useSharedValue(0);
  const flyScale = useSharedValue(1);
  const flyTranslateY = useSharedValue(0);
  const flyOpacity = useSharedValue(0);

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastVisible(true);
  };

  useEffect(() => {
    setIsOpponentConnected(WebSocketService.isOpponentConnected);
    if (roomCode) {
      WebSocketService.connect(roomCode);
    }
    WebSocketService.sendScreenChange('Photo', isCreator);

    const handleMessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        // Incoming photos are stored by SessionStore
        if (data.type === 'USER_JOINED') {
          setIsOpponentConnected(true);
          const role = isCreator ? 'Guest' : 'Host';
          showToast(`🎉 ${role} joined the room!`);
        } else if (data.type === 'ROOM_STATE' && data.userCount === 2) {
          setIsOpponentConnected(true);
        } else if (data.type === 'USER_LEFT') {
          setIsOpponentConnected(false);
          const role = isCreator ? 'Guest' : 'Host';
          showToast(`⚠️ ${role} left the room`);
        } else if (data.type === 'USER_SCREEN_CHANGE') {
          if (data.senderIsCreator !== isCreator) {
            const roleName = data.senderIsCreator ? 'Host' : 'Guest';
            const modeName = SCREEN_NAMES[data.screen] || data.screen;
            const msg = data.screen === 'Room'
              ? `📌 ${roleName} returned to Room`
              : `🚀 ${roleName} switched to ${modeName}`;
            showToast(msg);
          }
        }
      } catch (err) { }
    };

    WebSocketService.addListener(handleMessage);

    return () => {
      WebSocketService.removeListener(handleMessage);
      WebSocketService.sendScreenChange('Room', isCreator);
    };
  }, [isCreator, roomCode]);

  // Green flash when the guest joins and we are the host
  useEffect(() => {
    if (isCreator && isOpponentConnected) {
      flashOpacity.value = withSequence(
        withTiming(1, { duration: 300 }),
        withDelay(1800, withTiming(0, { duration: 500 }))
      );
    }
  }, [isOpponentConnected, isCreator]);

  const animatedFlashStyle = useAnimatedStyle(() => ({
    opacity: flashOpacity.value,
    display: flashOpacity.value === 0 ? 'none' : 'flex',
  }));

  const animatedFlyStyle = useAnimatedStyle(() => ({
    opacity: flyOpacity.value,
    transform: [
      { translateY: flyTranslateY.value },
      { scale: flyScale.value },
    ],
  }));

  const completePhotoTransition = () => {
    setFlyingUri(null);
    setActiveTab('feed');
  };

  // In-app live camera capture: resize + compress before sending
  const takePicture = async () => {
    if (!cameraRef.current || isCapturing || flyingUri) return;

    try {
      setIsCapturing(true);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: true,
        shutterSound: false,
      });
      if (!photo || !photo.uri) throw new Error('No photo captured');

      const context = ImageManipulator.manipulate(photo.uri);
      context.resize({ width: MAX_PHOTO_WIDTH });
      const image = await context.renderAsync();
      const result = await image.saveAsync({
        compress: PHOTO_QUALITY,
        format: SaveFormat.JPEG,
        base64: true,
      });

      if (!result.base64) throw new Error('Image processing failed');
      if (result.base64.length > MAX_PHOTO_CHARS) {
        showToast('Photo is too large to send. Please try again.');
        return;
      }

      const base64Data = `data:image/jpeg;base64,${result.base64}`;
      const newPhotoPayload = {
        type: 'PHOTO_SHARE',
        id: Math.random().toString(),
        image: base64Data,
        senderIsCreator: isCreator,
        timestamp: Date.now(),
      };

      SessionStore.addPhoto({
        id: newPhotoPayload.id,
        uri: base64Data,
        sender: isCreator ? 'Host' : 'Guest',
        isMe: true,
        timestamp: newPhotoPayload.timestamp,
      });

      WebSocketService.send(JSON.stringify(newPhotoPayload));

      // WhatsApp-style fly-to-feed transition
      setFlyingUri(base64Data);
      flyScale.value = 0.96;
      flyTranslateY.value = 0;
      flyOpacity.value = 1;

      flyScale.value = withSequence(
        withTiming(1, { duration: 100 }),
        withTiming(0.22, { duration: 320, easing: Easing.in(Easing.cubic) })
      );
      flyTranslateY.value = withDelay(
        100,
        withTiming(-240, { duration: 320, easing: Easing.in(Easing.cubic) })
      );
      flyOpacity.value = withDelay(
        260,
        withTiming(0, { duration: 160 }, (finished) => {
          if (finished) {
            runOnJS(completePhotoTransition)();
          }
        })
      );
    } catch (err) {
      showToast("Couldn't take the photo. Please try again.");
    } finally {
      setIsCapturing(false);
    }
  };

  const toggleCameraFacing = () => {
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
  };

  const formatTime = (ts) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const calculatedBottomPadding = Math.max((insets.bottom || 0) + 12, 20);

  const renderBackButton = () => (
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
  );

  const renderTabs = () => (
    <View style={styles.tabContainer}>
      {[
        { key: 'feed', icon: 'image', label: `Feed (${photos.length})` },
        { key: 'camera', icon: 'camera', label: 'Camera' },
      ].map((tab) => {
        const active = activeTab === tab.key;
        return (
          <BrutalButton
            key={tab.key}
            onPress={() => setActiveTab(tab.key)}
            backgroundColor={active ? ACCENT : '#27272A'}
            borderColor={active ? '#000000' : '#52525B'}
            shadowColor={active ? '#065F46' : '#3F3F46'}
            borderRadius={8}
            offset={3}
            contentStyle={styles.tabBtn}
          >
            <FontAwesome name={tab.icon} size={14} color={active ? '#000000' : '#E4E4E7'} />
            <Text style={[styles.tabText, active && styles.activeTabText]}>{tab.label}</Text>
          </BrutalButton>
        );
      })}
    </View>
  );

  // Camera permission screen
  if (activeTab === 'camera' && !permission?.granted) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.permissionContainer}>
          <FontAwesome name="camera" size={64} color={ACCENT} style={{ marginBottom: 16 }} />
          <Text style={styles.permissionTitle}>Camera Permission Required</Text>
          <Text style={styles.permissionSub}>
            We need camera permission to take live photos and share them instantly in the room.
          </Text>
          <BrutalButton
            onPress={requestPermission}
            backgroundColor={ACCENT}
            borderColor="#000000"
            shadowColor="#065F46"
            borderRadius={12}
            offset={4}
            contentStyle={styles.permissionBtn}
          >
            <Text style={styles.permissionBtnText}>Grant Camera Permission</Text>
          </BrutalButton>
          <BrutalButton
            onPress={() => setActiveTab('feed')}
            backgroundColor="#18181B"
            borderColor="#52525B"
            shadowColor="#3F3F46"
            borderRadius={12}
            offset={4}
            style={{ marginTop: 16 }}
            contentStyle={styles.permissionBtn}
          >
            <Text style={[styles.permissionBtnText, { color: '#E4E4E7' }]}>Back to Feed</Text>
          </BrutalButton>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopToast
        message={toastMessage}
        visible={toastVisible}
        onDismiss={() => setToastVisible(false)}
      />
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Animated.View style={[styles.headerFlash, animatedFlashStyle]} pointerEvents="none" />
          {renderBackButton()}
          {renderTabs()}
          {activeTab === 'camera' ? (
            <BrutalButton
              onPress={toggleCameraFacing}
              backgroundColor="#18181B"
              borderColor="#52525B"
              shadowColor="#3F3F46"
              borderRadius={10}
              offset={3}
              contentStyle={styles.flipButton}
            >
              <Ionicons name="camera-reverse" size={20} color="#FFFFFF" />
            </BrutalButton>
          ) : (
            <View style={styles.statusDotContainer}>
              <View style={[styles.statusDot, { backgroundColor: isOpponentConnected ? '#10B981' : '#F59E0B' }]} />
            </View>
          )}
        </View>

        {activeTab === 'camera' ? (
          <View style={[styles.cameraScreenContainer, { paddingBottom: calculatedBottomPadding }]}>
            <View style={styles.cameraFrameCenter}>
              <BrutalCard
                backgroundColor="#000000"
                borderColor={ACCENT}
                shadowColor="#065F46"
                borderWidth={3}
                borderRadius={64}
                offset={5}
                style={styles.cameraCardWrap}
                contentStyle={styles.cameraCardContent}
              >
                <CameraView style={styles.cameraView} facing={facing} ref={cameraRef} />
                {flyingUri && (
                  <Animated.View style={[styles.flyingPhotoOverlay, animatedFlyStyle]} pointerEvents="none">
                    <Image source={{ uri: flyingUri }} style={styles.flyingPhotoImage} resizeMode="cover" />
                  </Animated.View>
                )}
              </BrutalCard>
            </View>

            <View style={styles.cameraShutterRow}>
              <BrutalButton
                onPress={takePicture}
                disabled={isCapturing}
                backgroundColor={ACCENT}
                borderColor="#000000"
                shadowColor="#065F46"
                borderRadius={40}
                offset={5}
                contentStyle={styles.shutterButton}
              >
                {isCapturing ? (
                  <ActivityIndicator color="#000000" size="small" />
                ) : (
                  <FontAwesome name="camera" size={26} color="#000000" />
                )}
              </BrutalButton>
            </View>
          </View>
        ) : (
          /* Shared photo feed */
          <View style={styles.feedContainer}>
            {photos.length === 0 ? (
              <View style={styles.emptyStateContainer}>
                <FontAwesome name="image" size={56} color="#3F3F46" style={{ marginBottom: 12 }} />
                <Text style={styles.emptyTitle}>No Photos Yet</Text>
                <Text style={styles.emptySub}>
                  Switch to the Camera tab to take a live photo and share it with your friend in the room.
                </Text>
                <BrutalButton
                  onPress={() => setActiveTab('camera')}
                  backgroundColor={ACCENT}
                  borderColor="#000000"
                  shadowColor="#065F46"
                  borderRadius={12}
                  offset={4}
                  contentStyle={styles.goCameraBtn}
                >
                  <FontAwesome name="camera" size={16} color="#000000" style={{ marginRight: 6 }} />
                  <Text style={styles.goCameraBtnText}>Open Camera</Text>
                </BrutalButton>
              </View>
            ) : (
              <FlatList
                ref={flatListRef}
                data={photos}
                keyExtractor={(item) => item.id}
                contentContainerStyle={[styles.photoList, { paddingBottom: calculatedBottomPadding + 16 }]}
                onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
                onLayout={() => flatListRef.current?.scrollToEnd({ animated: false })}
                renderItem={({ item, index }) => (
                  <Animated.View entering={index === photos.length - 1 ? FadeInDown.springify().damping(16).stiffness(180) : undefined}>
                    <BrutalCard
                      backgroundColor="#18181B"
                      borderColor={item.isMe ? ACCENT : '#52525B'}
                      shadowColor={item.isMe ? '#065F46' : '#3F3F46'}
                      borderRadius={14}
                      offset={4}
                      style={[styles.photoCard, item.isMe ? styles.photoCardRight : styles.photoCardLeft]}
                      contentStyle={styles.photoCardContent}
                    >
                      <View style={styles.photoHeader}>
                        <Text style={[styles.senderBadge, item.isMe && styles.senderBadgeMe]}>
                          {item.sender}
                        </Text>
                        <Text style={styles.timeBadge}>{formatTime(item.timestamp)}</Text>
                      </View>

                      <TouchableOpacity activeOpacity={0.9} onPress={() => setSelectedPhoto(item.uri)}>
                        <Image source={{ uri: item.uri }} style={styles.photoImage} resizeMode="cover" />
                      </TouchableOpacity>
                    </BrutalCard>
                  </Animated.View>
                )}
              />
            )}
          </View>
        )}

        {/* Fullscreen photo viewer */}
        <Modal
          visible={!!selectedPhoto}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setSelectedPhoto(null)}
        >
          <View style={styles.modalOverlay}>
            <BrutalButton
              onPress={() => setSelectedPhoto(null)}
              backgroundColor="#18181B"
              borderColor="#FFFFFF"
              shadowColor="#3F3F46"
              borderRadius={10}
              offset={3}
              style={styles.modalCloseBtn}
              contentStyle={styles.modalCloseContent}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.modalCloseText}>Close</Text>
            </BrutalButton>

            {selectedPhoto && (
              <Image source={{ uri: selectedPhoto }} style={styles.fullImage} resizeMode="contain" />
            )}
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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 8,
    paddingBottom: 12,
    backgroundColor: '#18181B',
    borderBottomWidth: 3,
    borderBottomColor: ACCENT,
    overflow: 'hidden',
  },
  headerContentCamera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerCameraOverlay: {
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 12,
    paddingBottom: 14,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderBottomWidth: 3,
    borderBottomColor: ACCENT,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  headerFlash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 185, 129, 0.4)',
  },
  backButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  flipButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 6,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  tabText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 13,
  },
  activeTabText: {
    color: '#000000',
    fontFamily: 'BitcountSingle_700Bold',
  },
  statusDotContainer: {
    padding: 6,
  },
  cameraHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#000000',
  },
  cameraScreenContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cameraFrameCenter: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraCardWrap: {
    width: '100%',
    maxWidth: 420,
  },
  cameraCardContent: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: 64,
    overflow: 'hidden',
  },
  cameraView: {
    flex: 1,
    borderRadius: 60,
  },
  flyingPhotoOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 60,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: ACCENT,
  },
  flyingPhotoImage: {
    width: '100%',
    height: '100%',
  },
  cameraShutterRow: {
    paddingTop: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterButton: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedContainer: {
    flex: 1,
  },
  emptyStateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 20,
    marginBottom: 6,
  },
  emptySub: {
    fontFamily: 'BitcountSingle_400Regular',
    color: '#A1A1AA',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  goCameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  goCameraBtnText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#000000',
    fontSize: 14,
  },
  photoList: {
    padding: 16,
    gap: 16,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
    justifyContent: 'flex-end',
  },
  photoCard: {
    width: '82%',
    maxWidth: 400,
  },
  photoCardContent: {
    padding: 12,
  },
  photoCardLeft: {
    alignSelf: 'flex-start',
  },
  photoCardRight: {
    alignSelf: 'flex-end',
  },
  photoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  senderBadge: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FACC15',
    fontSize: 13,
  },
  senderBadgeMe: {
    color: ACCENT,
  },
  timeBadge: {
    fontFamily: 'BitcountSingle_400Regular',
    color: '#71717A',
    fontSize: 11,
  },
  photoImage: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 8,
    backgroundColor: '#09090B',
  },
  permissionContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  permissionTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 22,
    marginBottom: 8,
  },
  permissionSub: {
    fontFamily: 'BitcountSingle_400Regular',
    color: '#A1A1AA',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  permissionBtn: {
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  permissionBtnText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#000000',
    fontSize: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 44 : 54,
    right: 20,
    zIndex: 10,
  },
  modalCloseContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  modalCloseText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FFFFFF',
    fontSize: 14,
  },
  fullImage: {
    width: '95%',
    height: '80%',
  },
});
