import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  StatusBar,
  TextInput,
  Keyboard,
  FlatList,
  ScrollView,
  useWindowDimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedProps,
  withTiming,
  withSequence,
  withDelay
} from 'react-native-reanimated';
import { WebSocketService } from '../services/WebSocketService';
import TopToast from '../components/TopToast';
import BrutalButton from '../components/BrutalButton';
import BrutalCard from '../components/BrutalCard';
import { pickWord } from '../data/pictionaryWords';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const ACCENT = '#F472B6';
const ACCENT_SHADOW = '#9D174D';
const ROUND_SECONDS = 60;
const COLORS = ['#FACC15', '#EF4444', '#3B82F6', '#22C55E', '#A855F7', '#FFFFFF', '#000000'];

const ROUND_OPTIONS = [3, 5, 8];
const DIFFICULTY_OPTIONS = ['Easy', 'Medium', 'Hard', 'Mixed'];
const CATEGORY_OPTIONS = ['Animals', 'Food', 'Objects', 'Nature', 'Mixed'];
const DRAWER_OPTIONS = ['Host', 'Guest'];

const SCREEN_NAMES = {
  Drawing: 'Drawing',
  Message: 'Chat',
  Photo: 'Photo',
  Pictionary: 'Draw & Guess',
  Room: 'Room'
};

// Unicode-compatible tolerant string normalization
const normalizeText = (str) => {
  if (!str) return '';
  return str
    .trim()
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g').replace(/Ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/Ü/g, 'u')
    .replace(/ş/g, 's').replace(/Ş/g, 's')
    .replace(/ö/g, 'o').replace(/Ö/g, 'o')
    .replace(/ç/g, 'c').replace(/Ç/g, 'c')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
};

const send = (payload) => WebSocketService.send(JSON.stringify(payload));

// Selectable chip: filled pink when selected, dark otherwise
function Chip({ label, selected, onPress }) {
  return (
    <BrutalButton
      onPress={onPress}
      backgroundColor={selected ? ACCENT : '#18181B'}
      borderColor={selected ? '#000000' : '#52525B'}
      shadowColor={selected ? ACCENT_SHADOW : '#3F3F46'}
      borderRadius={8}
      offset={3}
      style={styles.chipWrapper}
      contentStyle={styles.chip}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </BrutalButton>
  );
}

function SettingRow({ title, options, value, onChange }) {
  return (
    <View style={styles.settingRow}>
      <Text style={styles.settingTitle}>{title}</Text>
      <View style={styles.chipRow}>
        {options.map((opt) => (
          <Chip key={String(opt)} label={String(opt)} selected={value === opt} onPress={() => onChange(opt)} />
        ))}
      </View>
    </View>
  );
}

function Scoreboard({ scores, isCreator }) {
  return (
    <View style={styles.scoreboard}>
      <View style={styles.scoreCol}>
        <Text style={styles.scoreLabel}>Host{isCreator ? ' (You)' : ''}</Text>
        <Text style={styles.scoreBig}>{scores.creator}</Text>
      </View>
      <Text style={styles.scoreVs}>VS</Text>
      <View style={styles.scoreCol}>
        <Text style={styles.scoreLabel}>Guest{!isCreator ? ' (You)' : ''}</Text>
        <Text style={styles.scoreBig}>{scores.participant}</Text>
      </View>
    </View>
  );
}

export default function PictionaryScreen({ route, navigation }) {
  const { roomCode, isCreator } = route.params;
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // Game state
  const [gamePhase, setGamePhase] = useState('SETUP'); // 'SETUP' | 'PLAYING' | 'FINISHED'
  const [settings, setSettings] = useState({ rounds: 5, difficulty: 'Mixed', category: 'Mixed', firstDrawer: 'Host' });
  const [round, setRound] = useState(1);
  const [totalRounds, setTotalRounds] = useState(5);
  const [drawerIsCreator, setDrawerIsCreator] = useState(true);
  const [currentWord, setCurrentWord] = useState('');
  const [scores, setScores] = useState({ creator: 0, participant: 0 });
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [gameStatus, setGameStatus] = useState('PLAYING'); // 'PLAYING' | 'WIN' | 'TIMEOUT'
  const [roundResult, setRoundResult] = useState(null); // { winner, points }
  const [hintUsed, setHintUsed] = useState(false);
  const [lastGuessToast, setLastGuessToast] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [toastVisible, setToastVisible] = useState(false);

  // Drawing state
  const [paths, setPaths] = useState([]);
  const [strokeColor, setStrokeColor] = useState(COLORS[0]);
  const [brushWidth, setBrushWidth] = useState(4);
  const [showBrushMenu, setShowBrushMenu] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [isOpponentConnected, setIsOpponentConnected] = useState(WebSocketService.isOpponentConnected);

  // Guess & chat state
  const [guessInput, setGuessInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [keyboardPadding, setKeyboardPadding] = useState(0);

  // Animation shared values
  const flashOpacity = useSharedValue(0);
  const brushMenuScale = useSharedValue(0.85);
  const brushMenuOpacity = useSharedValue(0);

  const currentPathSV = useSharedValue('');
  const remotePathSV = useSharedValue('');
  const remoteColorSV = useSharedValue(COLORS[0]);
  const remoteWidthSV = useSharedValue(4);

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
  const toastTimeoutRef = useRef(null);
  const flatListRef = useRef(null);
  const usedWordsRef = useRef(new Set());

  // Latest values for the WebSocket handler (avoids stale closures)
  const stateRef = useRef({});
  stateRef.current = { round, totalRounds, drawerIsCreator, currentWord, gameStatus, gamePhase, scores, settings };
  const fnsRef = useRef({});

  const isMyTurnToDraw = isCreator === drawerIsCreator;
  const isPlaying = gamePhase === 'PLAYING';

  const brushMenuAnimatedStyle = useAnimatedStyle(() => ({
    opacity: brushMenuOpacity.value,
    transform: [
      { translateY: (1 - brushMenuScale.value) * 8 },
      { scale: brushMenuScale.value }
    ],
  }));

  const closeBrushMenu = () => {
    brushMenuScale.value = withTiming(0.85, { duration: 120 });
    brushMenuOpacity.value = withTiming(0, { duration: 120 });
    setShowBrushMenu(false);
  };

  const toggleBrushMenu = () => {
    if (showBrushMenu) {
      closeBrushMenu();
    } else {
      setShowBrushMenu(true);
      brushMenuScale.value = withTiming(1, { duration: 150 });
      brushMenuOpacity.value = withTiming(1, { duration: 150 });
    }
  };

  const selectBrushWidth = (width) => {
    setBrushWidth(width);
    closeBrushMenu();
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setToastVisible(true);
  };

  const addScore = (senderIsCreator, points) => {
    setScores((prev) => (senderIsCreator
      ? { ...prev, creator: prev.creator + points }
      : { ...prev, participant: prev.participant + points }));
  };

  // Applies a round start locally (host and guest share this path)
  const applyStartRound = (data) => {
    setGamePhase('PLAYING');
    setRound(data.round);
    setTotalRounds(data.totalRounds);
    setDrawerIsCreator(data.drawerIsCreator);
    setCurrentWord(data.word);
    setTimeLeft(ROUND_SECONDS);
    setGameStatus('PLAYING');
    setRoundResult(null);
    setHintUsed(false);
    setPaths([]);
    currentPathSV.value = '';
    remotePathSV.value = '';
    currentPathRef.current = null;
    setChatMessages([]);
    setGuessInput('');
    setLastGuessToast(null);
    setShowBrushMenu(false);
    if (data.newGame) setScores({ creator: 0, participant: 0 });
  };

  // Host only: picks a word and broadcasts a round start
  const hostStartRound = (nextRound, nextDrawerIsCreator, newGame) => {
    const { settings: cfg, totalRounds: total } = stateRef.current;
    const word = pickWord(cfg.category, cfg.difficulty, usedWordsRef.current);
    usedWordsRef.current.add(word);
    const payload = {
      type: 'PICTIONARY_START_ROUND',
      round: nextRound,
      totalRounds: newGame ? cfg.rounds : total,
      drawerIsCreator: nextDrawerIsCreator,
      word,
      newGame
    };
    send(payload);
    applyStartRound(payload);
  };

  const hostStartGame = () => {
    if (!isCreator || !isOpponentConnected) return;
    usedWordsRef.current = new Set();
    hostStartRound(1, settings.firstDrawer === 'Host', true);
  };

  const hostAdvance = () => {
    const s = stateRef.current;
    if (s.round >= s.totalRounds) {
      setGamePhase('FINISHED');
      send({ type: 'PICTIONARY_FINISH' });
    } else {
      hostStartRound(s.round + 1, !s.drawerIsCreator, false);
    }
  };

  const applyReset = () => {
    usedWordsRef.current = new Set();
    setScores({ creator: 0, participant: 0 });
    setGameStatus('PLAYING');
    setRoundResult(null);
    setGamePhase('SETUP');
  };

  const handlePlayAgain = () => {
    if (!isCreator) return;
    send({ type: 'PICTIONARY_RESET' });
    applyReset();
  };

  const handleNextRoundPress = () => {
    if (isCreator) {
      hostAdvance();
    } else {
      send({ type: 'PICTIONARY_NEXT_ROUND_REQ' });
    }
  };

  fnsRef.current = { applyStartRound, hostAdvance, applyReset };

  // Round timer
  useEffect(() => {
    if (gamePhase !== 'PLAYING' || gameStatus !== 'PLAYING') return;

    const interval = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setGameStatus('TIMEOUT');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [gamePhase, gameStatus, round]);

  // Connection + WebSocket listener
  useEffect(() => {
    setIsOpponentConnected(WebSocketService.isOpponentConnected);
    if (roomCode) {
      WebSocketService.connect(roomCode);
    }
    WebSocketService.sendScreenChange('Pictionary', isCreator);

    const handleMessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        const s = stateRef.current;
        const fns = fnsRef.current;

        switch (data.type) {
          case 'PICTIONARY_START_ROUND':
            fns.applyStartRound(data);
            break;
          case 'PICTIONARY_DRAWING':
            if (data.path && typeof data.path === 'string' && !data.path.includes('NaN')) {
              remotePathSV.value = data.path;
              remoteColorSV.value = data.color || COLORS[0];
              remoteWidthSV.value = data.width || 4;
            }
            break;
          case 'PICTIONARY_END_DRAWING':
            if (data.path && typeof data.path === 'string' && !data.path.includes('NaN')) {
              setPaths((prev) => [...prev, { path: data.path, color: data.color || COLORS[0], width: data.width || 4 }]);
            }
            remotePathSV.value = '';
            break;
          case 'PICTIONARY_CLEAR':
            setPaths([]);
            remotePathSV.value = '';
            currentPathSV.value = '';
            break;
          case 'PICTIONARY_GUESS': {
            if (s.gamePhase !== 'PLAYING') break;
            const senderLabel = data.senderIsCreator ? 'Host' : 'Guest';
            const isCorrect = !!data.isCorrect;

            setLastGuessToast({ text: data.text, sender: senderLabel, isCorrect });
            if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
            toastTimeoutRef.current = setTimeout(() => setLastGuessToast(null), 3500);

            setChatMessages((prev) => [...prev, { id: Math.random().toString(), text: data.text, sender: senderLabel, isCorrect }]);

            // The guesser already applied the points locally; mirror them here exactly once
            if (isCorrect && s.gameStatus !== 'WIN') {
              const points = data.points || 100;
              setGameStatus('WIN');
              setRoundResult({ winner: senderLabel, points });
              addScore(!!data.senderIsCreator, points);
            }
            break;
          }
          case 'PICTIONARY_NEXT_ROUND_REQ':
            if (isCreator && s.gamePhase === 'PLAYING' && s.gameStatus !== 'PLAYING') {
              fns.hostAdvance();
            }
            break;
          case 'PICTIONARY_FINISH':
            setGamePhase('FINISHED');
            break;
          case 'PICTIONARY_RESET':
            fns.applyReset();
            break;
          case 'USER_JOINED':
            setIsOpponentConnected(true);
            showToast(`🎉 ${isCreator ? 'Guest' : 'Host'} joined the room!`);
            break;
          case 'ROOM_STATE':
            if (data.userCount === 2) setIsOpponentConnected(true);
            break;
          case 'USER_LEFT':
            setIsOpponentConnected(false);
            showToast(`⚠️ ${isCreator ? 'Guest' : 'Host'} left the room`);
            break;
          case 'USER_SCREEN_CHANGE':
            if (data.senderIsCreator !== isCreator) {
              const roleName = data.senderIsCreator ? 'Host' : 'Guest';
              const modeName = SCREEN_NAMES[data.screen] || data.screen;
              showToast(data.screen === 'Room'
                ? `📌 ${roleName} returned to Room`
                : `🚀 ${roleName} switched to ${modeName}`);
            }
            break;
          default:
            break;
        }
      } catch (err) { }
    };

    WebSocketService.addListener(handleMessage);

    return () => {
      WebSocketService.removeListener(handleMessage);
      WebSocketService.sendScreenChange('Room', isCreator);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Keyboard padding
  useEffect(() => {
    const showSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      let kbHeight = e.endCoordinates.height;
      if (Platform.OS === 'android') {
        kbHeight = kbHeight - (insets.bottom || 0);
      }
      setKeyboardPadding(kbHeight + 100);
    });
    const hideSub = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setKeyboardPadding(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [insets.bottom]);

  // Header flash when the opponent connects (host)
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

  // Touch coordinates scaled to the 1000-wide virtual canvas
  const currentScale = (canvasSize.width > 0 && !isNaN(canvasSize.width)) ? 1000 / canvasSize.width : 1;

  const getCoordinates = (e) => {
    if (!e || !e.nativeEvent) return { x: 0, y: 0 };
    const { locationX, locationY, pageX, pageY } = e.nativeEvent;
    let x = (locationX !== undefined && !isNaN(locationX)) ? locationX : (pageX || 0);
    let y = (locationY !== undefined && !isNaN(locationY)) ? locationY : (pageY || 0);

    if (isNaN(x) || !isFinite(x)) x = 0;
    if (isNaN(y) || !isFinite(y)) y = 0;

    return { x: Math.round(x * currentScale), y: Math.round(y * currentScale) };
  };

  const getValidWidth = () => {
    const scaledWidth = brushWidth * currentScale;
    return (isNaN(scaledWidth) || !isFinite(scaledWidth)) ? 4 : scaledWidth;
  };

  const canDraw = isMyTurnToDraw && isPlaying && gameStatus === 'PLAYING';

  const onTouchStart = (e) => {
    if (!canDraw || canvasSize.width <= 0) return;
    if (showBrushMenu) closeBrushMenu();
    const { x, y } = getCoordinates(e);
    if (isFinite(x) && isFinite(y)) {
      const newPath = `M${x},${y}`;
      currentPathSV.value = newPath;
      currentPathRef.current = newPath;

      send({ type: 'PICTIONARY_DRAWING', path: newPath, color: strokeColor, width: getValidWidth() });
      lastSendTime.current = Date.now();
    }
  };

  const onTouchMove = (e) => {
    if (!canDraw || canvasSize.width <= 0 || !currentPathRef.current) return;
    const { x, y } = getCoordinates(e);
    if (isFinite(x) && isFinite(y)) {
      const newPath = `${currentPathRef.current} L${x},${y}`;
      currentPathSV.value = newPath;
      currentPathRef.current = newPath;

      const now = Date.now();
      if (now - lastSendTime.current > 30) {
        send({ type: 'PICTIONARY_DRAWING', path: newPath, color: strokeColor, width: getValidWidth() });
        lastSendTime.current = now;
      }
    }
  };

  const onTouchEnd = () => {
    if (!canDraw || !currentPathRef.current) return;
    const finalPath = currentPathRef.current;
    if (typeof finalPath === 'string' && !finalPath.includes('NaN')) {
      const width = getValidWidth();
      setPaths((prev) => [...prev, { path: finalPath, color: strokeColor, width }]);
      send({ type: 'PICTIONARY_END_DRAWING', path: finalPath, color: strokeColor, width });
    }

    currentPathSV.value = '';
    currentPathRef.current = null;
  };

  const clearCanvas = () => {
    if (!canDraw) return;
    setPaths([]);
    currentPathSV.value = '';
    remotePathSV.value = '';
    send({ type: 'PICTIONARY_CLEAR' });
  };

  // Guess: only the correct guesser scores (100, or 50 with hint)
  const handleSendGuess = () => {
    if (!guessInput.trim() || isMyTurnToDraw || gameStatus !== 'PLAYING') return;

    const trimmed = guessInput.trim();
    const isCorrect = normalizeText(trimmed) === normalizeText(currentWord);
    const senderLabel = isCreator ? 'Host' : 'Guest';
    const points = isCorrect ? (hintUsed ? 50 : 100) : 0;

    setChatMessages((prev) => [...prev, { id: Math.random().toString(), text: trimmed, sender: senderLabel, isCorrect }]);
    setGuessInput('');

    if (isCorrect) {
      setGameStatus('WIN');
      setRoundResult({ winner: senderLabel, points });
      addScore(isCreator, points);
    }

    send({ type: 'PICTIONARY_GUESS', text: trimmed, senderIsCreator: isCreator, isCorrect, points });
  };

  // Masked word display; hint reveals the first letter
  const getMaskedWord = () => {
    if (!currentWord) return '';
    return currentWord
      .split('')
      .map((ch, i) => (ch === ' ' ? ' ' : (hintUsed && i === 0 ? ch : '_')))
      .join(' ');
  };

  const calculatedBottomPadding = keyboardPadding > 0
    ? keyboardPadding
    : Math.max((insets.bottom || 0) + 16, 28);

  const updateSetting = (key, value) => setSettings((prev) => ({ ...prev, [key]: value }));

  const renderSetup = () => (
    <ScrollView contentContainerStyle={styles.setupContent}>
      {isCreator ? (
        <>
          <BrutalCard borderColor={ACCENT} shadowColor={ACCENT_SHADOW} contentStyle={styles.setupCard}>
            <Text style={styles.setupTitle}>GAME SETTINGS</Text>
            <SettingRow title="Rounds" options={ROUND_OPTIONS} value={settings.rounds} onChange={(v) => updateSetting('rounds', v)} />
            <SettingRow title="Difficulty" options={DIFFICULTY_OPTIONS} value={settings.difficulty} onChange={(v) => updateSetting('difficulty', v)} />
            <SettingRow title="Category" options={CATEGORY_OPTIONS} value={settings.category} onChange={(v) => updateSetting('category', v)} />
            <SettingRow title="Draws first" options={DRAWER_OPTIONS} value={settings.firstDrawer} onChange={(v) => updateSetting('firstDrawer', v)} />
          </BrutalCard>

          {isOpponentConnected ? (
            <BrutalButton
              onPress={hostStartGame}
              backgroundColor="#10B981"
              borderColor="#000000"
              shadowColor="#065F46"
              borderRadius={12}
              offset={4}
              style={styles.fullWidth}
              contentStyle={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Start Game</Text>
            </BrutalButton>
          ) : (
            <Text style={styles.waitText}>Waiting for your friend to join...</Text>
          )}
        </>
      ) : (
        <BrutalCard borderColor={ACCENT} shadowColor={ACCENT_SHADOW} contentStyle={styles.setupCard}>
          <Text style={styles.setupTitle}>GET READY</Text>
          <Text style={styles.waitText}>Host is choosing the game settings...</Text>
        </BrutalCard>
      )}
    </ScrollView>
  );

  const renderFinished = () => {
    const diff = scores.creator - scores.participant;
    const iWon = isCreator ? diff > 0 : diff < 0;
    const headline = diff === 0 ? "It's a draw!" : (iWon ? 'You win!' : 'You lose!');
    const subline = diff === 0 ? '' : (diff > 0 ? 'Host wins the game' : 'Guest wins the game');

    return (
      <ScrollView contentContainerStyle={styles.setupContent}>
        <BrutalCard borderColor={ACCENT} shadowColor={ACCENT_SHADOW} contentStyle={styles.setupCard}>
          <Text style={styles.setupTitle}>FINAL RESULTS</Text>
          <Text style={styles.finalHeadline}>{headline}</Text>
          {!!subline && <Text style={styles.finalSubline}>{subline}</Text>}
          <Scoreboard scores={scores} isCreator={isCreator} />
        </BrutalCard>

        {isCreator ? (
          <BrutalButton
            onPress={handlePlayAgain}
            backgroundColor={ACCENT}
            borderColor="#000000"
            shadowColor={ACCENT_SHADOW}
            borderRadius={12}
            offset={4}
            style={styles.fullWidth}
            contentStyle={styles.primaryBtn}
          >
            <Text style={[styles.primaryBtnText, { color: '#000000' }]}>Play Again</Text>
          </BrutalButton>
        ) : (
          <Text style={styles.waitText}>Waiting for the host to play again...</Text>
        )}

        <BrutalButton
          onPress={() => navigation.goBack()}
          backgroundColor="#18181B"
          borderColor="#52525B"
          shadowColor="#3F3F46"
          borderRadius={12}
          offset={4}
          style={styles.fullWidth}
          contentStyle={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>Back to Room</Text>
        </BrutalButton>
      </ScrollView>
    );
  };

  const renderRoundModal = () => {
    const isLast = round >= totalRounds;
    const isWin = gameStatus === 'WIN';
    return (
      <View style={styles.modalOverlay}>
        <BrutalCard
          style={{ width: Math.min(windowWidth - 48, 380) }}
          borderColor={isWin ? '#10B981' : '#EF4444'}
          shadowColor={isWin ? '#065F46' : '#7F1D1D'}
          contentStyle={styles.modalBox}
        >
          <Text style={[styles.modalTitle, { color: isWin ? '#10B981' : '#EF4444' }]}>
            {isWin ? 'CORRECT GUESS!' : "TIME'S UP!"}
          </Text>
          <Text style={styles.modalWordHighlight}>{currentWord}</Text>
          {isWin && roundResult ? (
            <Text style={styles.modalSub}>
              {roundResult.winner} guessed it and earned <Text style={styles.modalPoints}>+{roundResult.points}</Text> points
            </Text>
          ) : (
            <Text style={styles.modalSub}>Nobody guessed the word in time.</Text>
          )}
          <Scoreboard scores={scores} isCreator={isCreator} />
          <Text style={styles.modalRound}>Round {round} of {totalRounds}</Text>

          <BrutalButton
            onPress={handleNextRoundPress}
            backgroundColor="#10B981"
            borderColor="#000000"
            shadowColor="#065F46"
            borderRadius={10}
            offset={4}
            style={styles.fullWidth}
            contentStyle={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>{isLast ? 'Final Results' : 'Next Round'}</Text>
          </BrutalButton>
        </BrutalCard>
      </View>
    );
  };

  const renderGame = () => (
    <View style={styles.gameArea}>
      {/* Role / word banner */}
      <View style={styles.roleBanner}>
        {isMyTurnToDraw ? (
          <>
            <Text style={styles.roleTitle}>🎨 YOUR TURN TO DRAW!</Text>
            <Text style={styles.wordTarget}>Your word: <Text style={styles.wordHighlight}>{currentWord}</Text></Text>
          </>
        ) : (
          <>
            <Text style={styles.roleTitleGuesser}>🔍 GUESS THE WORD!</Text>
            <Text style={styles.maskedWord}>{getMaskedWord()} ({currentWord.length} letters)</Text>
          </>
        )}
      </View>

      {/* Canvas */}
      <View style={styles.canvasContainer}>
        {isMyTurnToDraw && lastGuessToast && (
          <View style={[styles.drawerGuessToast, lastGuessToast.isCorrect && styles.drawerGuessToastCorrect]}>
            <Text style={[styles.drawerGuessToastText, lastGuessToast.isCorrect && styles.drawerGuessToastCorrectText]}>
              {lastGuessToast.isCorrect
                ? `🎉 ${lastGuessToast.sender} GUESSED IT RIGHT: ${currentWord}!`
                : `💬 [${lastGuessToast.sender}]: ${lastGuessToast.text}`}
            </Text>
          </View>
        )}

        <View
          style={styles.canvas}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setCanvasSize({ width, height });
          }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
        >
          <Svg
            style={StyleSheet.absoluteFill}
            viewBox={canvasSize.width > 0 ? `0 0 1000 ${canvasSize.height * currentScale}` : '0 0 1000 1000'}
            pointerEvents="none"
          >
            {paths.map((p, index) => (
              <Path
                key={index}
                d={p.path}
                stroke={p.color}
                strokeWidth={p.width}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            <AnimatedPath
              animatedProps={currentAnimatedProps}
              stroke={strokeColor}
              strokeWidth={brushWidth * currentScale}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <AnimatedPath
              animatedProps={remoteAnimatedProps}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>

        {isMyTurnToDraw && (
          <BrutalButton
            onPress={clearCanvas}
            backgroundColor="#18181B"
            borderColor="#EF4444"
            shadowColor="#7F1D1D"
            borderRadius={8}
            offset={3}
            style={styles.clearCanvasBtn}
            contentStyle={{ paddingHorizontal: 10, paddingVertical: 5 }}
          >
            <Text style={styles.clearCanvasText}>Clear</Text>
          </BrutalButton>
        )}
      </View>

      {/* Bottom: palette for the drawer, chat + guess box for the guesser */}
      <View style={[styles.bottomSection, { paddingBottom: calculatedBottomPadding }]}>
        {isMyTurnToDraw ? (
          <View style={styles.toolsContainer}>
            <View style={styles.colorPalette}>
              {COLORS.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.colorCircle, { backgroundColor: c }, strokeColor === c && styles.selectedColorCircle]}
                  onPress={() => setStrokeColor(c)}
                />
              ))}
            </View>

            <View style={styles.brushMenuWrapper}>
              {showBrushMenu && (
                <Animated.View style={[styles.brushMenuPopup, brushMenuAnimatedStyle]}>
                  <BrutalCard borderColor={ACCENT} shadowColor={ACCENT_SHADOW} borderRadius={10} offset={3} contentStyle={styles.brushMenuCard}>
                    {[4, 8, 14, 24].map((size) => (
                      <BrutalButton
                        key={size}
                        onPress={() => selectBrushWidth(size)}
                        backgroundColor={brushWidth === size ? '#27272A' : '#18181B'}
                        borderColor={brushWidth === size ? ACCENT : '#52525B'}
                        shadowColor="#3F3F46"
                        borderRadius={8}
                        offset={2}
                        contentStyle={styles.brushPopupItem}
                      >
                        <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: strokeColor, borderWidth: 1, borderColor: '#52525B' }} />
                        <Text style={styles.brushPopupText}>{size}px</Text>
                      </BrutalButton>
                    ))}
                  </BrutalCard>
                </Animated.View>
              )}

              <BrutalButton
                onPress={toggleBrushMenu}
                backgroundColor="#27272A"
                borderColor="#52525B"
                shadowColor="#3F3F46"
                borderRadius={8}
                offset={3}
                contentStyle={styles.brushToggleBtn}
              >
                <View style={{ width: Math.min(brushWidth, 18), height: Math.min(brushWidth, 18), borderRadius: Math.min(brushWidth, 18) / 2, backgroundColor: strokeColor, marginRight: 6, borderWidth: 1, borderColor: '#52525B' }} />
                <Text style={styles.brushToggleText}>Size</Text>
              </BrutalButton>
            </View>
          </View>
        ) : (
          <View style={styles.guessContainer}>
            <View style={styles.chatTicker}>
              <FlatList
                ref={flatListRef}
                data={chatMessages}
                keyExtractor={(item) => item.id}
                onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
                renderItem={({ item }) => (
                  <View style={[styles.chatBubble, item.isCorrect && styles.correctChatBubble]}>
                    <Text style={styles.chatSender}>{item.sender}: </Text>
                    <Text style={[styles.chatText, item.isCorrect && styles.correctChatText]}>{item.text}</Text>
                  </View>
                )}
                style={{ maxHeight: 70 }}
              />
            </View>

            <View style={styles.inputRow}>
              <TextInput
                style={styles.guessInput}
                placeholder="Type your guess..."
                placeholderTextColor="#71717A"
                value={guessInput}
                onChangeText={setGuessInput}
                onSubmitEditing={handleSendGuess}
                returnKeyType="send"
              />
              <BrutalButton
                onPress={() => setHintUsed(true)}
                disabled={hintUsed || gameStatus !== 'PLAYING'}
                backgroundColor="#FACC15"
                borderColor="#000000"
                shadowColor="#854D0E"
                borderRadius={8}
                offset={3}
                style={{ marginRight: 6 }}
                contentStyle={styles.sendBtn}
              >
                <Text style={styles.sendBtnText}>Hint</Text>
              </BrutalButton>
              <BrutalButton
                onPress={handleSendGuess}
                backgroundColor="#10B981"
                borderColor="#000000"
                shadowColor="#065F46"
                borderRadius={8}
                offset={3}
                contentStyle={styles.sendBtn}
              >
                <Text style={styles.sendBtnText}>Send</Text>
              </BrutalButton>
            </View>
          </View>
        )}
      </View>

      {gameStatus !== 'PLAYING' && renderRoundModal()}
    </View>
  );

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
            borderRadius={8}
            offset={3}
            contentStyle={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Room</Text>
          </BrutalButton>

          {isPlaying ? (
            <>
              <View style={styles.headerCenter}>
                <Text style={styles.roundText}>ROUND {round}/{totalRounds}</Text>
                <View style={styles.timerBadge}>
                  <Text style={[styles.timerText, timeLeft <= 10 && styles.timerDanger]}>⏱️ {timeLeft}s</Text>
                </View>
              </View>
              <View style={styles.scoreContainer}>
                <Text style={styles.scoreText}>H:{scores.creator} G:{scores.participant}</Text>
              </View>
            </>
          ) : (
            <Text style={styles.headerTitle}>DRAW & GUESS</Text>
          )}
        </View>

        {gamePhase === 'SETUP' && renderSetup()}
        {gamePhase === 'FINISHED' && renderFinished()}
        {isPlaying && renderGame()}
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
    borderBottomWidth: 3,
    borderBottomColor: ACCENT,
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
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  backButtonText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 14,
  },
  headerTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 18,
    marginRight: 8,
  },
  headerCenter: {
    alignItems: 'center',
  },
  roundText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 16,
  },
  timerBadge: {
    backgroundColor: '#27272A',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 2,
  },
  timerText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#10B981',
    fontSize: 14,
  },
  timerDanger: {
    color: '#EF4444',
  },
  scoreContainer: {
    backgroundColor: '#18181B',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#3F3F46',
  },
  scoreText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 12,
  },

  // Setup / finished
  setupContent: {
    padding: 20,
    paddingBottom: 40,
    gap: 20,
  },
  setupCard: {
    padding: 16,
    gap: 14,
  },
  setupTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 20,
    textAlign: 'center',
  },
  settingRow: {
    gap: 8,
  },
  settingTitle: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 13,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipWrapper: {
    marginBottom: 2,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 14,
  },
  chipTextSelected: {
    color: '#000000',
  },
  fullWidth: {
    width: '100%',
  },
  primaryBtn: {
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  primaryBtnText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 18,
  },
  waitText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 15,
    textAlign: 'center',
  },
  finalHeadline: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 32,
    textAlign: 'center',
  },
  finalSubline: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 14,
    textAlign: 'center',
  },
  scoreboard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  scoreCol: {
    alignItems: 'center',
    flex: 1,
  },
  scoreLabel: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 13,
  },
  scoreBig: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 38,
  },
  scoreVs: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 18,
  },

  // Game
  gameArea: {
    flex: 1,
  },
  roleBanner: {
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  roleTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 16,
  },
  roleTitleGuesser: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#3B82F6',
    fontSize: 16,
  },
  wordTarget: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    fontSize: 14,
    marginTop: 2,
  },
  wordHighlight: {
    color: '#FACC15',
    fontFamily: 'BitcountSingle_700Bold',
  },
  maskedWord: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FFFFFF',
    fontSize: 20,
    letterSpacing: 2,
    marginTop: 2,
  },
  canvasContainer: {
    flex: 1,
    marginHorizontal: 12,
  },
  canvas: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 3,
    borderColor: '#000000',
    overflow: 'hidden',
  },
  drawerGuessToast: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    zIndex: 10,
    backgroundColor: '#18181B',
    borderWidth: 2.5,
    borderColor: '#52525B',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  drawerGuessToastCorrect: {
    backgroundColor: '#10B981',
    borderColor: '#000000',
  },
  drawerGuessToastText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 14,
  },
  drawerGuessToastCorrectText: {
    color: '#000000',
  },
  clearCanvasBtn: {
    position: 'absolute',
    bottom: 10,
    right: 10,
  },
  clearCanvasText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#EF4444',
    fontSize: 13,
  },
  bottomSection: {
    paddingTop: 12,
    paddingHorizontal: 12,
  },
  toolsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  colorPalette: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  colorCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    borderColor: '#000000',
  },
  selectedColorCircle: {
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.15 }],
  },
  brushMenuWrapper: {
    position: 'relative',
    marginLeft: 8,
  },
  brushMenuPopup: {
    position: 'absolute',
    bottom: 52,
    right: 0,
    zIndex: 20,
  },
  brushMenuCard: {
    padding: 8,
    gap: 8,
  },
  brushPopupItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: 96,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 36,
  },
  brushPopupText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 12,
  },
  brushToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  brushToggleText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 14,
  },
  guessContainer: {
    gap: 8,
  },
  chatTicker: {
    minHeight: 24,
  },
  chatBubble: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    backgroundColor: '#18181B',
    borderWidth: 2,
    borderColor: '#3F3F46',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 4,
  },
  correctChatBubble: {
    backgroundColor: '#10B981',
    borderColor: '#000000',
  },
  chatSender: {
    fontFamily: 'BitcountSingle_700Bold',
    color: ACCENT,
    fontSize: 13,
  },
  chatText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 13,
  },
  correctChatText: {
    color: '#000000',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  guessInput: {
    flex: 1,
    height: 46,
    backgroundColor: '#18181B',
    borderWidth: 2.5,
    borderColor: '#52525B',
    borderRadius: 8,
    paddingHorizontal: 12,
    color: '#FFFFFF',
    fontFamily: 'BitcountSingle_600SemiBold',
    fontSize: 15,
    marginRight: 8,
  },
  sendBtn: {
    paddingHorizontal: 14,
    height: 42,
  },
  sendBtnText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#000000',
    fontSize: 15,
  },

  // Round-end overlay
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  modalBox: {
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontFamily: 'BitcountSingle_700Bold',
    fontSize: 24,
  },
  modalWordHighlight: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FACC15',
    fontSize: 28,
    textAlign: 'center',
  },
  modalSub: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#E4E4E7',
    fontSize: 14,
    textAlign: 'center',
  },
  modalPoints: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#10B981',
  },
  modalRound: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#71717A',
    fontSize: 13,
    marginBottom: 6,
  },
});
