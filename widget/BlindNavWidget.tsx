import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { performLocationUpdate } from '../src/WidgetTaskHandler';

export default function BlindNavWidget() {
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState<string | null>(null);

  const handleScan = async () => {
    // Provide an immediate haptic or visual feedback if desired
    setLoading(true);
    
    // Call the task handler which also handles TTS
    const result = await performLocationUpdate();
    
    if (result) {
      setLocation(result.location);
    } else {
      setLocation('Error formatting location');
    }
    
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>BlindNav</Text>
        <Text style={styles.subtitle}>Indoor Navigation Assistant</Text>
      </View>
      
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color="#ffffff" accessibilityLabel="Scanning surroundings" />
        ) : (
          <Text style={styles.locationText} accessibilityLiveRegion="polite">
            {location ? `Last Known Location:\n${location}` : 'Ready to scan surroundings.'}
          </Text>
        )}
      </View>

      <TouchableOpacity 
        style={styles.button} 
        onPress={handleScan}
        disabled={loading}
        accessibilityLabel="Scan and announce current location"
        accessibilityRole="button"
        accessibilityHint="Double tap to scan nearby WiFi signals, determine your indoor location, and hear it spoken aloud."
      >
        <Text style={styles.buttonText}>{loading ? 'Scanning...' : 'Where am I?'}</Text>
      </TouchableOpacity>
    </View>
  );
}

// Dark themed and high-contrast styling designed for accessibility
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121212', // Deep dark theme background
    padding: 24,
    justifyContent: 'space-between',
    borderRadius: 20,
    margin: 10,
    elevation: 8, // Shadow for Android
    shadowColor: '#000', // Shadow for iOS
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
  },
  header: {
    alignItems: 'center',
    marginTop: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 16,
    color: '#a0a0a0',
    marginTop: 8,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  locationText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#e0e0e0',
    textAlign: 'center',
    lineHeight: 34,
  },
  button: {
    backgroundColor: '#0A84FF', // High contrast, accessible blue
    paddingVertical: 24,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 20,
    minHeight: 80, // Large tap target area
    justifyContent: 'center',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
});
