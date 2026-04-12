import { Tabs } from 'expo-router';
import React from 'react';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // THE NUKE: Force it to be invisible, 0 height, and pushed off the bottom of the screen
        tabBarStyle: {
          display: 'none',
          height: 0,
          position: 'absolute',
          bottom: -100,
          borderTopWidth: 0,
          opacity: 0
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Hub' }} />
      <Tabs.Screen name="survey" options={{ title: 'Survey' }} />
      <Tabs.Screen name="train" options={{ title: 'Train' }} />
      <Tabs.Screen name="navigate" options={{ title: 'Navigate' }} />
      <Tabs.Screen name="builder" options={{ title: 'Builder' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}