import { Tabs } from 'expo-router';
import type { ColorValue, OpaqueColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme';

// RN 0.88 widened ColorValue to include null and number, but @expo/vector-icons
// still types `color` as string | OpaqueColorValue. Our tab tints are always theme
// strings, so this narrowing never changes what renders.
function iconColor(c: ColorValue): string | OpaqueColorValue | undefined {
  return c == null || typeof c === 'number' ? undefined : c;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarActiveTintColor: colors.accentLight,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Watches',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="eye-outline" size={size} color={iconColor(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Events',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="notifications-outline" size={size} color={iconColor(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
