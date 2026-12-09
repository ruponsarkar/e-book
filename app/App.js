import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { useScreenProtection } from './src/security';
import PrivacyCover from './src/components/PrivacyCover';
import { SERIF } from './src/components/BookCover';
import LoginScreen from './src/screens/LoginScreen';
import LibraryScreen from './src/screens/LibraryScreen';
import BookScreen from './src/screens/BookScreen';
import ReaderScreen from './src/screens/ReaderScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import NotificationsScreen from './src/screens/NotificationsScreen';
import HelpScreen from './src/screens/HelpScreen';
import QueryScreen from './src/screens/QueryScreen';
import ChatScreen from './src/screens/ChatScreen';
import HomeScreen from './src/screens/HomeScreen';
import PaperScreen from './src/screens/PaperScreen';
import PersonScreen from './src/screens/PersonScreen';
import LeaderboardScreen from './src/screens/LeaderboardScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import PremiumScreen from './src/screens/PremiumScreen';
import TeamsScreen from './src/screens/TeamsScreen';
import TeamScreen from './src/screens/TeamScreen';
import ChallengeScreen from './src/screens/ChallengeScreen';
import NewChallengeScreen from './src/screens/NewChallengeScreen';
import { openNotice } from './src/ui/kit';
import { ChatProvider, useChat } from './src/chat/ChatContext';
import NotificationBanner from './src/components/NotificationBanner';
import { useSessionTracking } from './src/activity';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const navigationRef = createNavigationContainerRef();
const PAPER_HEADER = {
  headerStyle: { backgroundColor: '#f6f1e7' },
  headerShadowVisible: false,
};

const TAB_ICONS = {
  Library: ['library', 'library-outline'],
  Today: ['document-text', 'document-text-outline'],
  Chat: ['chatbubbles', 'chatbubbles-outline'],
  Teams: ['people', 'people-outline'],
  Profile: ['person-circle', 'person-circle-outline'],
};

// The Premium page opens from the payment page's "back to the app" link: exambook://premium
const linking = {
  prefixes: ['exambook://'],
  config: { screens: { Premium: 'premium' } },
};

// Bottom menu: Books · Tests · Chat · Teams · Profile (Help is reached from Profile).
// The app opens on Books. The tests screen keeps its route name "Today" so notification links
// and other screens that open it by name still work.
function HomeTabs() {
  const chat = useChat();
  return (
    <Tab.Navigator
      initialRouteName="Library"
      screenOptions={({ route }) => ({
        ...PAPER_HEADER,
        headerTitleStyle: { fontFamily: SERIF },
        tabBarActiveTintColor: '#1f3a5f',
        tabBarInactiveTintColor: '#a99b80',
        tabBarStyle: { backgroundColor: '#fbf7ee', borderTopColor: '#e6dcc8' },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        tabBarHideOnKeyboard: true,
        tabBarIcon: ({ focused, color, size }) => <Ionicons name={TAB_ICONS[route.name][focused ? 0 : 1]} size={size} color={color} />,
      })}
    >
      <Tab.Screen name="Library" component={LibraryScreen} options={{ title: 'My Books', tabBarLabel: 'Books' }} />
      <Tab.Screen name="Today" component={HomeScreen} options={{ title: 'Mock & live tests', tabBarLabel: 'Tests' }} />
      <Tab.Screen
        name="Chat"
        component={ChatScreen}
        options={{ title: 'Community', tabBarLabel: 'Chat', tabBarBadge: chat?.unread ? (chat.unread > 99 ? '99+' : chat.unread) : undefined, tabBarBadgeStyle: { backgroundColor: '#c0392b', fontSize: 10 } }}
      />
      <Tab.Screen name="Teams" component={TeamsScreen} options={{ title: 'Teams & challenges', tabBarLabel: 'Teams' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
    </Tab.Navigator>
  );
}

function Root() {
  const { user, loading } = useAuth();
  // Blocks screenshots and screen recording for the whole app (Android always; iOS where supported).
  useScreenProtection();
  // Time spent in the app, sent to the server for the admin's activity reports.
  useSessionTracking(Boolean(user));

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Stack.Navigator>
      {user ? (
        <>
          <Stack.Screen name="Home" component={HomeTabs} options={{ headerShown: false }} />
          <Stack.Screen
            name="Book"
            component={BookScreen}
            options={{
              title: '',
              headerStyle: { backgroundColor: '#f6f1e7' },
              headerShadowVisible: false,
            }}
          />
          <Stack.Screen name="Reader" component={ReaderScreen} options={({ route }) => ({ title: route.params.title })} />
          <Stack.Screen
            name="Notifications"
            component={NotificationsScreen}
            options={{ title: 'Notifications', ...PAPER_HEADER }}
          />
          <Stack.Screen name="Query" component={QueryScreen} options={{ title: 'Conversation', ...PAPER_HEADER }} />
          <Stack.Screen name="Help" component={HelpScreen} options={{ title: 'Help & feedback', ...PAPER_HEADER }} />
          <Stack.Screen
            name="Paper"
            component={PaperScreen}
            // One screen per paper (and per result being viewed): opening a paper that is already
            // open goes back to it instead of stacking a second copy (e.g. after a double tap).
            getId={({ params }) => `${params?.id}|${params?.attempt || ''}`}
            options={{ title: '', ...PAPER_HEADER }}
          />
          <Stack.Screen name="Leaderboard" component={LeaderboardScreen} options={{ title: 'Leaderboard', ...PAPER_HEADER }} />
          <Stack.Screen name="History" component={HistoryScreen} options={{ title: 'My results', ...PAPER_HEADER }} />
          <Stack.Screen name="Premium" component={PremiumScreen} options={{ title: 'Premium', ...PAPER_HEADER }} />
          <Stack.Screen name="Person" component={PersonScreen} options={{ title: 'Profile', ...PAPER_HEADER }} />
          <Stack.Screen name="Team" component={TeamScreen} options={{ title: 'Team', ...PAPER_HEADER }} />
          <Stack.Screen name="TeamChat" component={ChatScreen} options={{ title: 'Team chat', ...PAPER_HEADER }} />
          <Stack.Screen name="Challenge" component={ChallengeScreen} options={{ title: 'Challenge', ...PAPER_HEADER }} />
          <Stack.Screen name="NewChallenge" component={NewChallengeScreen} options={{ title: 'New challenge', ...PAPER_HEADER }} />
        </>
      ) : (
        <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
      )}
    </Stack.Navigator>
  );
}

function SignedInOnly({ children }) {
  const { user } = useAuth();
  return user ? children : null;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ChatProvider>
        <NavigationContainer ref={navigationRef} linking={linking}>
          <StatusBar style="dark" />
          <Root />
          <SignedInOnly>
            <NotificationBanner
              onOpen={(n) =>
                navigationRef.isReady() && (openNotice(navigationRef, n) || navigationRef.navigate('Notifications'))
              }
            />
          </SignedInOnly>
        </NavigationContainer>
        </ChatProvider>
        {/* Hides the page in the app switcher so content can't be read from the recent-apps view. */}
        <PrivacyCover />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
