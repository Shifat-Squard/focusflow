import React from 'react';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from '@/theme/colors';
import { DashboardScreen } from '@/screens/DashboardScreen';
import { SessionLogScreen } from '@/screens/SessionLogScreen';
import { AnalyticsScreen } from '@/screens/AnalyticsScreen';
import { AccountScreen } from '@/screens/AccountScreen';
import { AuthScreen } from '@/screens/AuthScreen';
import { AboutScreen } from '@/screens/AboutScreen';

export type RootStackParamList = {
  Dashboard: undefined;
  SessionLog: undefined;
  Analytics: undefined;
  Account: undefined;
  Auth: undefined;
  About: undefined;
};

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

const Stack = createNativeStackNavigator<RootStackParamList>();

const navTheme = {
  ...DefaultTheme,
  dark: true,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.accent,
    background: colors.bg,
    card: colors.bgElevated,
    text: colors.textPrimary,
    border: colors.border,
    notification: colors.accent,
  },
};

export function AppNavigator() {
  return (
    <NavigationContainer ref={navigationRef} theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Dashboard" component={DashboardScreen} />
        <Stack.Screen name="SessionLog" component={SessionLogScreen} />
        <Stack.Screen name="Analytics" component={AnalyticsScreen} />
        <Stack.Screen name="Account" component={AccountScreen} />
        <Stack.Screen name="Auth" component={AuthScreen} />
        <Stack.Screen name="About" component={AboutScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
