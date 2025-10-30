import React, { useEffect, useState, createContext, useContext, ReactNode } from 'react';
import { Platform, StatusBar, View, ActivityIndicator, Alert } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { styles, lightTheme, darkTheme } from './styles';
import { authenticateUser, refreshAuthToken, logoutUser } from './services/authentication';
import { fetchUserProfile } from './services/user';
import { fetchActiveRides } from './services/rides';

import AuthStack from './navigation/AuthStack';
import MainTabNavigator from './navigation/MainTabNavigator';
import AdminDashboard from './screens/AdminDashboard';
import LoadingScreen from './components/LoadingScreen';

type User = {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  token: string;
};

type AuthContextType = {
  user: User | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshToken: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const Stack = createStackNavigator();

const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const signIn = async (email: string, password: string) => {
    try {
      const authResponse = await authenticateUser(email, password);
      if (authResponse.token) {
        const profile = await fetchUserProfile(authResponse.token);
        const loggedInUser: User = {
          id: profile.id,
          name: profile.name,
          email: profile.email,
          role: profile.role,
          token: authResponse.token,
        };
        setUser(loggedInUser);
        await AsyncStorage.setItem('userToken', authResponse.token);
      } else {
        throw new Error('Authentication failed');
      }
    } catch (error) {
      Alert.alert('Login Error', (error as Error).message);
      throw error;
    }
  };

  const signOut = async () => {
    setUser(null);
    await AsyncStorage.removeItem('userToken');
    await logoutUser();
  };

  const refreshToken = async () => {
    if (!user) return;
    try {
      const newToken = await refreshAuthToken(user.token);
      if (newToken) {
        setUser({ ...user, token: newToken });
        await AsyncStorage.setItem('userToken', newToken);
      } else {
        await signOut();
      }
    } catch {
      await signOut();
    }
  };

  useEffect(() => {
    const bootstrapAsync = async () => {
      try {
        const token = await AsyncStorage.getItem('userToken');
        if (token) {
          const profile = await fetchUserProfile(token);
          setUser({
            id: profile.id,
            name: profile.name,
            email: profile.email,
            role: profile.role,
            token,
          });
        }
      } catch {
        // ignore errors on bootstrap
      } finally {
        setLoading(false);
      }
    };
    bootstrapAsync();
  }, []);

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <AuthContext.Provider value={{ user, signIn, signOut, refreshToken }}>
      {children}
    </AuthContext.Provider>
  );
};

const App = () => {
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    // Platform-specific UI adjustments
    if (Platform.OS === 'android') {
      StatusBar.setBackgroundColor(isDarkMode ? darkTheme.statusBar : lightTheme.statusBar);
    }
    StatusBar.setBarStyle(isDarkMode ? 'light-content' : 'dark-content');
  }, [isDarkMode]);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <AppContent isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} />
      </AuthProvider>
    </SafeAreaProvider>
  );
};

type AppContentProps = {
  isDarkMode: boolean;
  setIsDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
};

const AppContent = ({ isDarkMode, setIsDarkMode }: AppContentProps) => {
  const { user } = useAuth();
  const [rides, setRides] = useState([]);
  const [loadingRides, setLoadingRides] = useState(true);

  useEffect(() => {
    let isMounted = true;
    const loadRides = async () => {
      if (!user) {
        setRides([]);
        setLoadingRides(false);
        return;
      }
      try {
        setLoadingRides(true);
        const activeRides = await fetchActiveRides(user.token);
        if (isMounted) {
          setRides(activeRides);
        }
      } catch (error) {
        Alert.alert('Error', 'Failed to load rides. Please try again later.');
      } finally {
        if (isMounted) setLoadingRides(false);
      }
    };
    loadRides();
    return () => {
      isMounted = false;
    };
  }, [user]);

  if (!user) {
    return (
      <NavigationContainer theme={isDarkMode ? DarkTheme : DefaultTheme}>
        <AuthStack />
      </NavigationContainer>
    );
  }

  if (loadingRides) {
    return <LoadingScreen />;
  }

  return (
    <NavigationContainer theme={isDarkMode ? DarkTheme : DefaultTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {user.role === 'admin' ? (
          <Stack.Screen name="AdminDashboard" component={AdminDashboard} />
        ) : (
          <Stack.Screen name="Main" options={{ headerShown: false }}>
            {() => <MainTabNavigator rides={rides} isDarkMode={isDarkMode} setIsDarkMode={setIsDarkMode} />}
          </Stack.Screen>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default App;