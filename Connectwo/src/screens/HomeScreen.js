import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, KeyboardAvoidingView, Platform, SafeAreaView, useWindowDimensions } from 'react-native';
import AmbientBackground from '../components/AmbientBackground';
import BrutalButton from '../components/BrutalButton';
import TopToast from '../components/TopToast';

export default function HomeScreen({ navigation }) {
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 500;
  const [roomCode, setRoomCode] = useState('');
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const handleCreateRoom = () => {
    // Rastgele 5 haneli kod oluştur
    const code = Math.random().toString(36).substring(2, 7).toUpperCase();
    navigation.navigate('Room', { roomCode: code, isCreator: true });
  };

  const handleJoinRoom = () => {
    if (roomCode.trim().length > 0) {
      navigation.navigate('Room', { roomCode: roomCode.trim().toUpperCase(), isCreator: false });
    } else {
      setToastMessage('Please enter a valid room code.');
      setToastVisible(true);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <TopToast
        message={toastMessage}
        visible={toastVisible}
        icon="alert-circle-outline"
        onDismiss={() => setToastVisible(false)}
      />
      <AmbientBackground />
      <KeyboardAvoidingView 
        style={styles.container} 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.content, isTablet && styles.contentTablet]}>
          <Text style={[styles.title, isTablet && styles.titleTablet]}>Connectwo</Text>
          <Text style={[styles.subtitle, isTablet && styles.subtitleTablet]}>Real-time drawing & chat</Text>

          <BrutalButton
            onPress={handleCreateRoom}
            backgroundColor="#FACC15"
            borderColor="#000000"
            shadowColor="#854D0E"
            borderRadius={12}
            offset={5}
            style={styles.primaryButtonWrapper}
            contentStyle={[styles.primaryButton, isTablet && styles.buttonTablet]}
          >
            <Text style={[styles.primaryButtonText, isTablet && styles.buttonTextTablet]}>Create Room</Text>
          </BrutalButton>

          <View style={[styles.dividerContainer, isTablet && styles.dividerContainerTablet]}>
            <View style={styles.divider} />
            <Text style={[styles.dividerText, isTablet && styles.dividerTextTablet]}>OR</Text>
            <View style={styles.divider} />
          </View>

          <TextInput
            style={[styles.input, isTablet && styles.inputTablet]}
            placeholder="Enter Room Code"
            placeholderTextColor="#A1A1AA"
            value={roomCode}
            onChangeText={setRoomCode}
            autoCapitalize="characters"
            maxLength={6}
          />
          
          <BrutalButton
            onPress={handleJoinRoom}
            backgroundColor="#18181B"
            borderColor="#FACC15"
            shadowColor="#FACC15"
            borderRadius={12}
            offset={5}
            contentStyle={[styles.secondaryButton, isTablet && styles.buttonTablet]}
          >
            <Text style={[styles.secondaryButtonText, isTablet && styles.buttonTextTablet]}>Join Room</Text>
          </BrutalButton>
        </View>
      </KeyboardAvoidingView>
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
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontFamily: 'BitcountSingle_700Bold',
    fontSize: 48,
    color: '#FACC15',
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: 1,
  },
  subtitle: {
    fontFamily: 'BitcountSingle_400Regular',
    fontSize: 16,
    color: '#A1A1AA',
    textAlign: 'center',
    marginBottom: 56,
  },
  primaryButtonWrapper: {
    marginBottom: 32,
  },
  primaryButton: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  primaryButtonText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#000000',
    fontSize: 18,
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
  },
  divider: {
    flex: 1,
    height: 2,
    backgroundColor: '#27272A',
  },
  dividerText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#A1A1AA',
    paddingHorizontal: 16,
    fontSize: 14,
  },
  input: {
    fontFamily: 'BitcountSingle_600SemiBold',
    backgroundColor: '#18181B',
    color: '#FFFFFF',
    paddingVertical: 18,
    paddingHorizontal: 24,
    borderRadius: 12,
    fontSize: 20,
    borderWidth: 2.5,
    borderColor: '#52525B',
    marginBottom: 16,
    textAlign: 'center',
    letterSpacing: 4,
  },
  secondaryButton: {
    paddingVertical: 18,
    alignItems: 'center',
  },
  secondaryButtonText: {
    fontFamily: 'BitcountSingle_700Bold',
    color: '#FACC15',
    fontSize: 18,
  },
  contentTablet: {
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
    padding: 40,
  },
  titleTablet: {
    fontSize: 72,
    marginBottom: 16,
  },
  subtitleTablet: {
    fontSize: 24,
    marginBottom: 80,
  },
  buttonTablet: {
    paddingVertical: 24,
    borderRadius: 24,
  },
  buttonTextTablet: {
    fontSize: 24,
  },
  dividerContainerTablet: {
    marginBottom: 48,
  },
  dividerTextTablet: {
    fontSize: 18,
    paddingHorizontal: 24,
  },
  inputTablet: {
    paddingVertical: 24,
    fontSize: 28,
    borderRadius: 24,
    marginBottom: 24,
  }
});
