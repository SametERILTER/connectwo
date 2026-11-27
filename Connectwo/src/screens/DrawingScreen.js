import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SafeAreaView, Platform, StatusBar, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, useAnimatedProps, withTiming, withSequence, withDelay } from 'react-native-reanimated';
import { WebSocketService } from '../services/WebSocketService';
import { SessionStore, useSessionSlice } from '../services/SessionStore';
import TopToast from '../components/TopToast';
import BrutalButton from '../components/BrutalButton';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const ACCENT = '#FACC15';
const COLORS = ['#FACC15', '#EF4444', '#3B82F6', '#22C55E', '#A855F7', '#FFFFFF'];
const PEN_WIDTH = 4;
const ERASER_RADIUS = 22; // in canvas units (canvas is 1000 units wide)

const SCREEN_NAMES = {
  Drawing: 'Drawing',
  Message: 'Chat',
  Photo: 'Photo',
  Pictionary: 'Draw & Guess',
  Room: 'Room'
};

// ---- Stroke hit-testing for the eraser -------------------------------------
const pointsCache = new Map();

const parsePoints = (d) => {
  let pts = pointsCache.get(d);
  if (pts) return pts;
  const nums = d.match(/-?\d+(?:\.\d+)?/g) || [];
  pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push([parseFloat(nums[i]), parseFloat(nums[i + 1])]);
  }
  if (pointsCache.size > 500) pointsCache.clear();
  pointsCache.set(d, pts);
  return pts;
};

const distToSegment = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
};

const strokeHit = (d, x, y, radius) => {
  const pts = parsePoints(d);
  if (pts.length === 0) return false;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= radius;
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= radius) return true;
  }
  return false;
};

export default function DrawingScreen({ route, navigation }) {
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 500;
  const { roomCode, isCreator } = route.params;
  const paths = useSessionSlice('paths');
  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser'
  const [strokeColor, setStrokeColor] = useState(COLORS[0]);
  const [isOpponentConnected, setIsOpponentConnected] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  // Animation
  const flashOpacity = useSharedValue(0);

  // Reanimated shared values for smooth drawing (UI thread)
  const currentPathSV = useSharedValue("");
  const remotePathSV = useSharedValue("");
  const remoteColorSV = useSharedValue(COLORS[0]);
  const remoteWidthSV = useSharedValue(PEN_WIDTH);

  // Eraser cursor ring
  const cursorX = useSharedValue(0);
  const cursorY = useSharedValue(0);
  const cursorOpacity = useSharedValue(0);

  const currentAnimatedProps = useAnimatedProps(() => ({
    d: currentPathSV.value,
  }));

  const remoteAnimatedProps = useAnimatedProps(() => ({
    d: remotePathSV.value,
    stroke: remoteColorSV.value,
    strokeWidth: remoteWidthSV.value,
  }));

  const currentPathRef = useRef(null);
  const lastSendTime = useRef(0);
  const pathsRef = useRef(paths);
  const erasedThisGestureRef = useRef(new Set());
  pathsRef.current = paths;

  useEffect(() => {
    if (roomCode) {
      WebSocketService.connect(roomCode);
    }
    WebSocketService.sendScreenChange('Drawing', isCreator);

    const handleMessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === 'DRAWING') {
          remotePathSV.value = data.path;
          remoteColorSV.value = data.color || COLORS[0];
          remoteWidthSV.value = data.width || PEN_WIDTH;
        } else if (data.type === 'END_DRAWING') {
          // The finished stroke itself is stored by SessionStore
          remotePathSV.value = "";
        } else if (data.type === 'CLEAR') {
          remotePathSV.value = "";
          currentPathSV.value = "";
        } else if (data.type === 'USER_JOINED') {
          setIsOpponentConnected(true);
          const role = isCreator ? 'Guest' : 'Host';
          setToastMessage(`${role} joined the room!`);
          setToastVisible(true);
        } else if (data.type === 'USER_LEFT') {
          setIsOpponentConnected(false);
          const role = isCreator ? 'Guest' : 'Host';
          setToastMessage(`${role} left the room`);
          setToastVisible(true);
        } else if (data.type === 'ROOM_STATE') {
          if (data.userCount === 2) {
            setIsOpponentConnected(true);
          }
        } else if (data.type === 'USER_SCREEN_CHANGE') {
          if (data.senderIsCreator !== isCreator) {
            const roleName = data.senderIsCreator ? 'Host' : 'Guest';
            const modeName = SCREEN_NAMES[data.screen] || data.screen;
            const msg = data.screen === 'Room'
              ? `${roleName} returned to Room`
              : `${roleName} switched to ${modeName}`;
            setToastMessage(msg);
            setToastVisible(true);
          }
        }
      } catch (err) {
        // Ignore non-JSON messages
      }
    };

    WebSocketService.addListener(handleMessage);

    // Sync opponent connection state
    setIsOpponentConnected(WebSocketService.isOpponentConnected);

    return () => {
      WebSocketService.removeListener(handleMessage);
      WebSocketService.sendScreenChange('Room', isCreator);
    };
  }, [roomCode, isCreator]);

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

  const currentScale = canvasSize.width > 0 ? 1000 / canvasSize.width : 1;
  const eraserRingSize = (ERASER_RADIUS * 2) / currentScale;

  const cursorStyle = useAnimatedStyle(() => ({
    opacity: cursorOpacity.value,
    transform: [
      { translateX: cursorX.value - eraserRingSize / 2 },
      { translateY: cursorY.value - eraserRingSize / 2 },
    ],
  }));

  const getRawCoordinates = (e) => {
    const { locationX, locationY, pageX, pageY } = e.nativeEvent;
    const x = (locationX !== undefined && !isNaN(locationX)) ? locationX : pageX;
    const y = (locationY !== undefined && !isNaN(locationY)) ? locationY : pageY;
    return { x, y };
  };

  const getCoordinates = (e) => {
    const { x, y } = getRawCoordinates(e);
    return { x: x * currentScale, y: y * currentScale };
  };

  const eraseAt = (e) => {
    const raw = getRawCoordinates(e);
    cursorX.value = raw.x;
    cursorY.value = raw.y;

    const x = raw.x * currentScale;
    const y = raw.y * currentScale;
    const hitIds = [];
    for (const p of pathsRef.current) {
      if (erasedThisGestureRef.current.has(p.id)) continue;
      if (strokeHit(p.path, x, y, ERASER_RADIUS + (p.width || PEN_WIDTH) / 2)) {
        hitIds.push(p.id);
      }
    }

    if (hitIds.length > 0) {
      hitIds.forEach((id) => erasedThisGestureRef.current.add(id));
      SessionStore.removePaths(hitIds);
      WebSocketService.send(JSON.stringify({ type: 'ERASE', ids: hitIds }));
    }
  };

  const onTouchStart = (e) => {
    if (canvasSize.width === 0) return;

    if (tool === 'eraser') {
      erasedThisGestureRef.current = new Set();
      cursorOpacity.value = withTiming(1, { duration: 80 });
      eraseAt(e);
      return;
    }

    const { x, y } = getCoordinates(e);
    if (x !== undefined && y !== undefined) {
      const newPath = `M${x},${y}`;
      currentPathSV.value = newPath;
      currentPathRef.current = newPath;

      WebSocketService.send(JSON.stringify({ type: 'DRAWING', path: newPath, color: strokeColor, width: PEN_WIDTH * currentScale }));
      lastSendTime.current = Date.now();
    }
  };

  const onTouchMove = (e) => {
    if (canvasSize.width === 0) return;

    if (tool === 'eraser') {
      eraseAt(e);
      return;
    }

    if (!currentPathRef.current) return;
    const { x, y } = getCoordinates(e);
    if (x !== undefined && y !== undefined) {
      const newPath = `${currentPathRef.current} L${x},${y}`;
      currentPathSV.value = newPath;
      currentPathRef.current = newPath;

      const now = Date.now();
      if (now - lastSendTime.current > 30) { // 30ms throttling
        WebSocketService.send(JSON.stringify({ type: 'DRAWING', path: newPath, color: strokeColor, width: PEN_WIDTH * currentScale }));
        lastSendTime.current = now;
      }
    }
  };

  const onTouchEnd = () => {
    if (tool === 'eraser') {
      cursorOpacity.value = withTiming(0, { duration: 150 });
      return;
    }

    const finalPath = currentPathRef.current;
    if (finalPath) {
      const scaledWidth = PEN_WIDTH * currentScale;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      SessionStore.addPath({ id, path: finalPath, color: strokeColor, width: scaledWidth, mine: true });
      WebSocketService.send(JSON.stringify({
        type: 'END_DRAWING',
        id,
        path: finalPath,
        color: strokeColor,
        width: scaledWidth,
        senderIsCreator: isCreator,
      }));
      currentPathSV.value = "";
      currentPathRef.current = null;
    }
  };

  const clearCanvas = () => {
    SessionStore.clearPaths();
    currentPathSV.value = "";
    remotePathSV.value = "";
    WebSocketService.send(JSON.stringify({ type: 'CLEAR' }));
  };

  const canUndo = paths.some((p) => p.mine);

  const undoLast = () => {
    const mine = pathsRef.current.filter((p) => p.mine);
    if (mine.length === 0) return;
    const last = mine[mine.length - 1];
    SessionStore.removePaths([last.id]);
    WebSocketService.send(JSON.stringify({ type: 'UNDO', id: last.id }));
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopToast
        message={toastMessage}
        visible={toastVisible}
        onDismiss={() => setToastVisible(false)}
      />
      <View style={styles.container}>
        <View style={styles.header}>
          <Animated.View style={[styles.headerFlash, animatedFlashStyle]} pointerEvents="none" />
          <BrutalButton
            onPress={() => navigation.goBack()}
            backgroundColor="#18181B"
            borderColor="#52525B"
            shadowColor="#3F3F46"
            borderRadius={10}
            offset={3}
            contentStyle={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </BrutalButton>
          <View style={styles.headerTitleContainer} pointerEvents="none">
            <Text style={styles.headerSubtitle}>{isCreator ? 'Host' : 'Guest'}</Text>
            <Text style={styles.headerTitle}>Room: {roomCode}</Text>
          </View>
          <View style={[styles.statusDot, { backgroundColor: isOpponentConnected ? '#10B981' : '#F59E0B' }]} />
        </View>

        <View
          style={styles.canvasContainer}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setCanvasSize({ width, height });
          }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={onTouchStart}
          onResponderMove={onTouchMove}
          onResponderRelease={onTouchEnd}
          onResponderTerminate={onTouchEnd}
        >
          <Svg
            width="100%"
            height="100%"
            style={StyleSheet.absoluteFill}
            viewBox={canvasSize.width > 0 ? `0 0 1000 ${canvasSize.height * currentScale}` : "0 0 1000 1000"}
          >
            {paths.map((item) => (
              <Path
                key={item.id}
                d={item.path}
                stroke={item.color}
                strokeWidth={item.width || PEN_WIDTH}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ))}
            <AnimatedPath
              animatedProps={currentAnimatedProps}
              stroke={strokeColor}
              strokeWidth={PEN_WIDTH * currentScale}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <AnimatedPath
              animatedProps={remoteAnimatedProps}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>

          {/* Eraser ring that follows the finger */}
          {tool === 'eraser' && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.eraserRing,
                { width: eraserRingSize, height: eraserRingSize, borderRadius: eraserRingSize / 2 },
                cursorStyle,
              ]}
            />
          )}
        </View>

        <View style={[styles.toolbar, isTablet && styles.toolbarTablet]}>
          <BrutalButton
            onPress={undoLast}
            disabled={!canUndo}
            backgroundColor="#27272A"
            borderColor="#52525B"
            shadowColor="#3F3F46"
            borderRadius={10}
            offset={3}
            contentStyle={[styles.toolButton, isTablet && styles.toolButtonTablet]}
          >
            <Text style={[styles.toolButtonText, isTablet && styles.toolButtonTextTablet]}>Undo</Text>
          </BrutalButton>

          <BrutalButton
            onPress={clearCanvas}
            backgroundColor="#27272A"
            borderColor="#EF4444"
            shadowColor="#7F1D1D"
            borderRadius={10}
            offset={3}
            contentStyle={[styles.toolButton, isTablet && styles.toolButtonTablet]}
          >
            <Text style={[styles.toolButtonText, isTablet && styles.toolButtonTextTablet]}>Clear</Text>
          </BrutalButton>

          <View style={[styles.colorPickerContainer, isTablet && styles.colorPickerContainerTablet]}>
            {COLORS.map((c) => (
              <TouchableOpacity
                key={c}
                activeOpacity={0.8}
                style={[
                  styles.colorCircle,
                  isTablet && styles.colorCircleTablet,
                  { backgroundColor: c },
                  tool === 'pen' && strokeColor === c && styles.selectedColorCircle
                ]}
                onPress={() => {
                  setStrokeColor(c);
                  setTool('pen');
                }}
              />
            ))}
          </View>

          <BrutalButton
            onPress={() => setTool((prev) => (prev === 'eraser' ? 'pen' : 'eraser'))}
            backgroundColor={tool === 'eraser' ? ACCENT : '#27272A'}
            borderColor={tool === 'eraser' ? '#000000' : '#52525B'}
            shadowColor={tool === 'eraser' ? '#854D0E' : '#3F3F46'}
            borderRadius={10}
            offset={3}
            contentStyle={[styles.toolButton, isTablet && styles.toolButtonTablet]}
          >
            <Text style={[
              styles.toolButtonText,
              isTablet && styles.toolButtonTextTablet,
              { color: tool === 'eraser' ? '#121212' : '#FFFFFF' }
            ]}>Eraser</Text>
          </BrutalButton>
        </View>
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
    paddingHorizontal: 12,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 12 : 12,
    paddingBottom: 12,
    backgroundColor: '#18181B',
    borderBottomWidth: 3,
    borderBottomColor: ACCENT,
    overflow: 'hidden', // keep the absolute flash inside the header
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
  backButtonText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 15,
  },
  headerTitleContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSubtitle: {
    fontFamily: 'BitcountSingle_400Regular',
    fontSize: 12,
    color: '#A1A1AA',
    marginBottom: 2,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  headerTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    fontSize: 18,
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  statusDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#000000',
  },
  canvasContainer: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  eraserRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  toolbar: {
    minHeight: 80,
    backgroundColor: '#18181B',
    borderTopWidth: 3,
    borderTopColor: ACCENT,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 80 : 72,
    paddingHorizontal: 8,
    gap: 12,
  },
  toolButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  toolButtonText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FFFFFF',
  },
  colorPickerContainer: {
    flexDirection: 'row',
    gap: 8,
  },
  colorCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.5,
    borderColor: '#000000',
  },
  selectedColorCircle: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.2 }],
  },
  toolbarTablet: {
    minHeight: 120,
    paddingTop: 24,
    paddingBottom: Platform.OS === 'ios' ? 100 : 40,
    gap: 32,
  },
  toolButtonTablet: {
    paddingVertical: 16,
    paddingHorizontal: 32,
  },
  toolButtonTextTablet: {
    fontSize: 24,
  },
  colorPickerContainerTablet: {
    gap: 16,
  },
  colorCircleTablet: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
});
