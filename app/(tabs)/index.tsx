import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Accelerometer } from 'expo-sensors';
import * as Speech from 'expo-speech';
import React, { useEffect, useRef } from 'react';
import { Dimensions, PanResponder, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function GestureHubScreen() {
  const router = useRouter();
  const lastSpokenRef = useRef("Main Hub. Swipe Up for Survey, Left for Train, Right for Navigate, and Down for Builder. Long Press for Namehub");

  const speak = (text: string) => {
    Speech.stop();
    Speech.speak(text, { rate: 1.1, language: 'en' });
  };

  useEffect(() => {
    speak(lastSpokenRef.current);
  }, []);

  useEffect(() => {
    Accelerometer.setUpdateInterval(400);
    const subscription = Accelerometer.addListener(accelerometerData => {
      const { x, y, z } = accelerometerData;
      const acceleration = Math.sqrt(x * x + y * y + z * z);

      if (acceleration > 2.5) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        speak("Emergency Repeat: " + lastSpokenRef.current);
      }
    });
    return () => subscription.remove();
  }, []);

  const announceGestures = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    speak(lastSpokenRef.current);
  };

  const panResponder = useRef(
    PanResponder.create({
      // THE FIX: Only claim the gesture if it's a real swipe (moved more than 20px).
      // This stops it from fighting with the Pressable taps!
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return Math.abs(gestureState.dx) > 20 || Math.abs(gestureState.dy) > 20;
      },
      onPanResponderRelease: (evt, gestureState) => {
        const { dx, dy } = gestureState;

        // Extra check to ensure it was a purposeful swipe
        if (Math.abs(dx) > 50 || Math.abs(dy) > 50) {
          if (Math.abs(dx) > Math.abs(dy)) {
            if (dx > 0) {
              // SWIPE RIGHT
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              speak("Opening Navigation");
              router.push('/navigate');
            } else {
              // SWIPE LEFT
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              speak("Opening Training Mode");
              router.push('/train');
            }
          } else {
            if (dy > 0) {
              // SWIPE DOWN
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              speak("Opening Builder");
              router.push('/builder');
            } else {
              // SWIPE UP
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              speak("Opening Survey Mode");
              router.push('/survey');
            }
          }
        }
      }
    })
  ).current;

  let lastTap = 0;
  const handlePress = () => {
    const now = Date.now();
    if (now - lastTap < 300) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      speak(lastSpokenRef.current);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    lastTap = now;
  };

  const handleSettingsPress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    speak("Opening Settings");
    router.push('/settings');
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.settingsButton}
        onPress={handleSettingsPress}
        accessibilityLabel="Settings"
        accessibilityRole="button"
      >
        <Ionicons name="settings-outline" size={40} color="#00E5FF" />
      </TouchableOpacity>

      <View style={styles.gestureArea} {...panResponder.panHandlers}>
        <Pressable
          style={styles.fullScreenButton}
          onPress={handlePress}
          onLongPress={announceGestures}
          delayLongPress={800}
          accessibilityRole="button"
          accessibilityLabel="Main Gesture Hub"
        >
          <View style={styles.circle}>
            <View style={styles.verticalLine} />
            <View style={styles.horizontalLine} />
            <View style={styles.centerDot} />

            <Text style={[styles.label, styles.topLabel]}>⬆ SURVEY</Text>
            <Text style={[styles.label, styles.leftLabel]}>⬅ TRAIN</Text>
            <Text style={[styles.label, styles.rightLabel]}>NAV ➡</Text>
            <Text style={[styles.label, styles.bottomLabel]}>⬇ BUILDER</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  settingsButton: {
    position: 'absolute',
    top: 60,
    right: 30,
    zIndex: 10,
    padding: 10,
  },
  gestureArea: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  fullScreenButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: '100%',
  },
  circle: {
    width: width * 0.85,
    height: width * 0.85,
    borderRadius: width * 0.5,
    backgroundColor: '#111',
    borderWidth: 4,
    borderColor: '#00E5FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.4,
    shadowRadius: 30,
    elevation: 10,
    position: 'relative',
  },
  verticalLine: {
    position: 'absolute',
    width: 2,
    height: '100%',
    backgroundColor: '#00E5FF',
    opacity: 0.3,
  },
  horizontalLine: {
    position: 'absolute',
    width: '100%',
    height: 2,
    backgroundColor: '#00E5FF',
    opacity: 0.3,
  },
  centerDot: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#00E5FF',
    zIndex: 5,
  },
  label: {
    color: '#00E5FF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 2,
    position: 'absolute',
    backgroundColor: '#111',
    paddingHorizontal: 8,
  },
  topLabel: { top: 40 },
  bottomLabel: { bottom: 40 },
  leftLabel: { left: 20 },
  rightLabel: { right: 20 },
});