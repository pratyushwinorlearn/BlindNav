import { crossValidate } from '@/src/knn';
import { loadData, StorageData } from '@/src/storage';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function TrainScreen() {
  const router = useRouter();
  const [data, setData] = useState<StorageData | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [isTraining, setIsTraining] = useState(false);

  const speak = (text: string) => {
    Speech.stop();
    Speech.speak(text, { rate: 1.1, language: 'en' });
  };

  useFocusEffect(
    useCallback(() => {
      loadData().then(setData);
      setAccuracy(null);
      setTimeout(() => {
        speak(
          'Train screen. ' +
          'Swipe up to return to Hub. ' +
          'Tap the big green button to train the positioning model.'
        );
      }, 500);
      return () => { Speech.stop(); }; // KILL SWITCH
    }, [])
  );

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        return Math.abs(gestureState.dx) > 30 || Math.abs(gestureState.dy) > 30;
      },
      onPanResponderRelease: (evt, gestureState) => {
        const { dy } = gestureState;
        if (dy < -50) {
          // SWIPE UP - Go Home
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.navigate('/');
        }
      }
    })
  ).current;

  const handleTrain = () => {
    if (!data) return;
    setIsTraining(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    speak('Training started. Please wait.');
    setTimeout(() => {
      const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
      const score = crossValidate(activeFp, 3);
      setAccuracy(score);
      setIsTraining(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      speak(`Training complete. Accuracy is ${score} percent.`);
    }, 500);
  };

  if (!data) return <ActivityIndicator style={{ marginTop: 50 }} color="#00FF88" />;

  const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
  const labelCounts = activeFp.reduce((acc, fp) => {
    acc[fp.label] = (acc[fp.label] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title}>TRAIN</Text>
        <Text style={styles.subtitle}>
          {data.venues.find(v => v.id === data.activeVenueId)?.name ?? 'Unknown Venue'}
        </Text>

        <View style={styles.statsCard}>
          <Text style={styles.statsNum}>{activeFp.length}</Text>
          <Text style={styles.statsLabel}>TOTAL FINGERPRINTS</Text>
        </View>

        {accuracy !== null && (
          <View style={[styles.accuracyCard, accuracy >= 70 ? styles.accuracyGood : styles.accuracyWeak]}>
            <Text style={styles.accuracyLabel}>ACCURACY</Text>
            <Text style={styles.accuracyNum}>{accuracy}%</Text>
            <Text style={styles.accuracyHint}>
              {accuracy >= 80 ? '✓ Excellent — ready to navigate' :
                accuracy >= 60 ? '△ Good — collect more data for better results' :
                  '✗ Low — collect more fingerprints per location'}
            </Text>
          </View>
        )}

        <TouchableOpacity
          style={[styles.trainButton, (isTraining || activeFp.length < 2) && styles.trainButtonDisabled]}
          onPress={handleTrain}
          disabled={isTraining || activeFp.length < 2}
          accessibilityRole="button"
          accessibilityLabel="Train and evaluate model"
        >
          <Text style={styles.trainButtonText}>
            {isTraining ? '⏳  EVALUATING...' : '⚡  TRAIN MODEL'}
          </Text>
        </TouchableOpacity>

        {activeFp.length < 2 && (
          <Text style={styles.warning}>Need at least 2 fingerprints to train.</Text>
        )}

        <View style={styles.distCard}>
          <Text style={styles.distTitle}>DATA DISTRIBUTION</Text>
          {Object.entries(labelCounts).length === 0 ? (
            <Text style={styles.distEmpty}>No fingerprints yet. Go to Survey first.</Text>
          ) : (
            Object.entries(labelCounts).map(([lbl, count]) => (
              <View key={lbl} style={styles.distRow}>
                <Text style={styles.distLabel}>{lbl}</Text>
                <View style={styles.distBarBg}>
                  <View style={[styles.distBarFill, {
                    width: `${Math.min((count / 16) * 100, 100)}%` as any
                  }]} />
                </View>
                <Text style={styles.distCount}>{count}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  content: { alignItems: 'center', padding: 20, paddingBottom: 60 },
  title: { color: '#00FF88', fontSize: 32, fontWeight: '900', letterSpacing: 6, marginTop: 40, marginBottom: 4 },
  subtitle: { color: '#555', fontSize: 14, letterSpacing: 2, marginBottom: 24 },

  statsCard: {
    width: '100%', backgroundColor: '#0a0a0a',
    borderWidth: 1, borderColor: '#1a3a2a',
    borderRadius: 12, padding: 24, alignItems: 'center', marginBottom: 20,
  },
  statsNum: { color: '#00FF88', fontSize: 64, fontWeight: '900', lineHeight: 70 },
  statsLabel: { color: '#555', fontSize: 11, letterSpacing: 4, fontWeight: '700' },

  accuracyCard: {
    width: '100%', borderRadius: 12,
    padding: 20, alignItems: 'center', marginBottom: 20,
    borderWidth: 1,
  },
  accuracyGood: { backgroundColor: '#001a0d', borderColor: '#00FF88' },
  accuracyWeak: { backgroundColor: '#1a0a00', borderColor: '#FF9500' },
  accuracyLabel: { color: '#555', fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 8 },
  accuracyNum: { color: '#FFFFFF', fontSize: 72, fontWeight: '900', lineHeight: 80 },
  accuracyHint: { color: '#888', fontSize: 14, textAlign: 'center', marginTop: 8 },

  trainButton: {
    width: '100%', paddingVertical: 28,
    backgroundColor: '#00FF88', borderRadius: 14,
    alignItems: 'center', marginBottom: 12,
  },
  trainButtonDisabled: { backgroundColor: '#1a3a2a' },
  trainButtonText: { color: '#000000', fontSize: 20, fontWeight: '900', letterSpacing: 2 },

  warning: { color: '#FF9500', fontSize: 14, marginBottom: 20, textAlign: 'center' },

  distCard: {
    width: '100%', backgroundColor: '#0a0a0a',
    borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 12, padding: 16,
  },
  distTitle: { color: '#555', fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 16 },
  distRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  distLabel: { color: '#888', fontSize: 13, width: 100 },
  distBarBg: { flex: 1, height: 4, backgroundColor: '#111', borderRadius: 2, overflow: 'hidden', marginHorizontal: 8 },
  distBarFill: { height: '100%', backgroundColor: '#00FF88', borderRadius: 2 },
  distCount: { color: '#00FF88', fontSize: 13, fontWeight: '700', width: 28, textAlign: 'right' },
  distEmpty: { color: '#333', fontSize: 14, textAlign: 'center', paddingVertical: 16 },
});