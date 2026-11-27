import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import HomeScreen from './src/screens/HomeScreen';
import RoomScreen from './src/screens/RoomScreen';
import DrawingScreen from './src/screens/DrawingScreen';
import MessageScreen from './src/screens/MessageScreen';
import PhotoScreen from './src/screens/PhotoScreen';
import PictionaryScreen from './src/screens/PictionaryScreen';
import { StatusBar } from 'react-native';
import { 
  useFonts, 
  BitcountSingle_400Regular,
  BitcountSingle_500Medium,
  BitcountSingle_600SemiBold,
  BitcountSingle_700Bold
} from '@expo-google-fonts/bitcount-single';

const Stack = createNativeStackNavigator();

export default function App() {
  const [fontsLoaded] = useFonts({
    BitcountSingle_400Regular,
    BitcountSingle_500Medium,
    BitcountSingle_600SemiBold,
    BitcountSingle_700Bold,
  });

  if (!fontsLoaded) {
    return null;
  }

  // Text ve TextInput bileşenleri için varsayılan fontu ayarlama
  const defaultFontFamily = { fontFamily: 'BitcountSingle_400Regular' };

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor="#121212" />
      <NavigationContainer>
        <Stack.Navigator 
          initialRouteName="Home"
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: '#121212' },
            animation: 'slide_from_right'
          }}
        >
          <Stack.Screen name="Home" component={HomeScreen} />
          <Stack.Screen name="Room" component={RoomScreen} />
          <Stack.Screen name="Drawing" component={DrawingScreen} />
          <Stack.Screen name="Message" component={MessageScreen} />
          <Stack.Screen name="Photo" component={PhotoScreen} />
          <Stack.Screen name="Pictionary" component={PictionaryScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </>
  );
}
