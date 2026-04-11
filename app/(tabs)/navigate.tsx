import { PredictionSmoother } from '@/src/knn';
import { ObstacleDetector } from '@/src/ObstacleDetector';
import { calculateRoute, getAvailableDestinations } from '@/src/pathfinding';
import { loadData, StorageData } from '@/src/storage';
import { useSensorFusion } from '@/src/useSensorFusion';
import { scanWifi } from '@/src/WifiScanner';
import Voice, { SpeechResultsEvent } from '@react-native-voice/voice';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
// FIX: Added PermissionsAndroid and Platform to the imports
import { PermissionsAndroid, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Rect } from 'react-native-svg';

export default function NavigateScreen() {
  const [data, setData] = useState<StorageData | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{ label: string, x: number, y: number, confidence: number } | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const [currentInstruction, setCurrentInstruction] = useState<string | null>(null);

  const [isListening, setIsListening] = useState(false);

  const { heading } = useSensorFusion();

  const lastSpokenLabel = useRef<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const ttsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const smootherRef = useRef(new PredictionSmoother());

  const currentLocationRef = useRef<{ label: string, x: number, y: number, confidence: number } | null>(null);
  const currentInstructionRef = useRef<string | null>(null);
  const headingRef = useRef<number>(0);

  useEffect(() => { currentLocationRef.current = currentLocation; }, [currentLocation]);
  useEffect(() => { currentInstructionRef.current = currentInstruction; }, [currentInstruction]);
  useEffect(() => { headingRef.current = heading; }, [heading]);

  useFocusEffect(
    useCallback(() => {
      loadData().then(setData);
      return () => stopNavigation();
    }, [])
  );

  useEffect(() => {
    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      const results = e.value;
      if (results && results.length > 0) {
        const transcript = results[0].toLowerCase().replace(/\s+/g, '');
        const availableDests = data ? getAvailableDestinations(data.fingerprints, data.activeVenueId) : [];

        let foundDest = null;
        for (const d of availableDests) {
          const safeD = d.toLowerCase().replace(/\s+/g, '');
          if (transcript.includes(safeD)) {
            foundDest = d;
            break;
          }
        }

        if (foundDest) {
          setDestination(foundDest);
          Speech.speak(`Routing to ${foundDest}.`);
        } else {
          Speech.speak("Sorry, I did not recognize that destination.");
        }
      }
      setIsListening(false);
    };

    Voice.onSpeechError = () => setIsListening(false);
    Voice.onSpeechEnd = () => setIsListening(false);

    return () => {
      Voice.destroy().then(Voice.removeAllListeners);
    };
  }, [data]);

  // FIX: Added the Runtime Permission Request block
  const startListening = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: "Microphone Permission",
            message: "BlindNav needs access to your microphone so you can speak your destination.",
            buttonNeutral: "Ask Me Later",
            buttonNegative: "Cancel",
            buttonPositive: "OK"
          }
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Speech.speak("Microphone permission denied. Please enable it in your phone settings.");
          return;
        }
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      Speech.speak("Listening.");
      setIsListening(true);
      await Voice.start('en-US');
    } catch (e) {
      console.error(e);
      setIsListening(false);
    }
  };

  const startNavigation = () => setIsNavigating(true);

  const stopNavigation = () => {
    setIsNavigating(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (ttsTimerRef.current) clearInterval(ttsTimerRef.current);
    lastSpokenLabel.current = null;
    smootherRef.current.reset();
    setDestination(null);
    setCurrentInstruction(null);
  };

  const handleLocationUpdate = (locLabel: string) => {
    if (locLabel === lastSpokenLabel.current) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    lastSpokenLabel.current = locLabel;

    if (destination && data) {
      const safeLoc = locLabel.toLowerCase().replace(/\s+/g, '');
      const safeDest = destination.toLowerCase().replace(/\s+/g, '');

      const routeResult = calculateRoute(
        safeLoc,
        safeDest,
        headingRef.current,
        data.fingerprints,
        data.edges,
        data.activeVenueId,
        data.stepMultiplier
      );

      if (routeResult.instructions && routeResult.instructions.length > 0) {
        Speech.speak(routeResult.instructions[0]);
        setCurrentInstruction(routeResult.instructions[0]);
      } else if (safeLoc === safeDest) {
        Speech.speak("You have arrived at your destination.");
        setCurrentInstruction("You have arrived!");
        setDestination(null);
      } else {
        Speech.speak(`Cannot find a path from ${locLabel}. Routing cancelled.`);
        setCurrentInstruction("Route Error");
        setDestination(null);
      }
    } else {
      Speech.speak(`${locLabel}`);
      setCurrentInstruction(null);
    }
  };

  const scanLoop = async () => {
    if (!isNavigating) return;
    try {
      const networks = await scanWifi();
      if (networks && data) {
        const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
        if (activeFp.length > 0) {
          const signals: Record<string, number> = {};
          networks.forEach(n => signals[n.BSSID] = n.level);

          const prediction = smootherRef.current.getSmoothedPrediction(signals, activeFp, 5);
          if (prediction) {
            setCurrentLocation(prediction);
            handleLocationUpdate(prediction.label);
          }
        }
      }
    } catch (e) {
      console.warn(e);
    }
    if (isNavigating) timerRef.current = setTimeout(scanLoop, 1000);
  };

  useEffect(() => {
    if (isNavigating) {
      scanLoop();
      ttsTimerRef.current = setInterval(() => {
        if (destination && currentInstructionRef.current && currentInstructionRef.current !== "Route Error") {
          Speech.speak(currentInstructionRef.current);
        } else if (currentLocationRef.current && !destination) {
          Speech.speak(`Current location: ${currentLocationRef.current.label}`);
        }
      }, 8000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (ttsTimerRef.current) clearInterval(ttsTimerRef.current);
    };
  }, [isNavigating, data, destination]);

  const mapWidth = 300, mapHeight = 300;
  let maxX = 10, maxY = 10, minX = 0, minY = 0;
  if (data) {
    const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
    if (activeFp.length > 0) {
      maxX = Math.max(...activeFp.map(f => f.x), 10);
      maxY = Math.max(...activeFp.map(f => f.y), 10);
      minX = Math.min(...activeFp.map(f => f.x), 0);
      minY = Math.min(...activeFp.map(f => f.y), 0);
    }
  }
  const padding = 2, rangeX = (maxX - minX + padding * 2), rangeY = (maxY - minY + padding * 2);
  const scaleX = mapWidth / rangeX, scaleY = mapHeight / rangeY;
  const toSvgX = (x: number) => (x - minX + padding) * scaleX;
  const toSvgY = (y: number) => (y - minY + padding) * scaleY;
  const confidencePct = currentLocation ? Math.round(currentLocation.confidence * 100) : 0;

  const availableDestinations = data ? getAvailableDestinations(data.fingerprints, data.activeVenueId) : [];

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ alignItems: 'center', paddingBottom: 40 }} accessible={true}>
      <Text style={styles.title} accessibilityRole="header">Navigate</Text>

      <TouchableOpacity
        style={[styles.voiceButton, isListening && styles.voiceButtonActive]}
        onPress={startListening}
        accessibilityRole="button"
        accessibilityLabel="Voice Command"
        accessibilityHint="Double tap and say the name of the room you want to go to."
      >
        <Text style={styles.voiceButtonText}>
          {isListening ? "Listening..." : "🎤 Tap to Speak Destination"}
        </Text>
      </TouchableOpacity>

      <View style={styles.destinationContainer}>
        <Text style={styles.destinationTitle} accessibilityRole="text">Or select manually:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.destinationScroll}>
          {availableDestinations.map((node) => (
            <TouchableOpacity
              key={node}
              style={[styles.destButton, destination === node && styles.destButtonActive]}
              onPress={() => {
                setDestination(node);
                Speech.speak(`Routing to ${node}.`);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Route to ${node}`}
            >
              <Text style={styles.destButtonText}>{node}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={[styles.destButton, styles.destButtonClear]}
            onPress={() => {
              setDestination(null);
              setCurrentInstruction(null);
              Speech.speak("Routing cancelled.");
            }}
            accessibilityRole="button"
            accessibilityLabel="Cancel Route"
          >
            <Text style={styles.destButtonText}>Clear</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      <TouchableOpacity
        style={[styles.button, isNavigating ? styles.buttonStop : styles.buttonStart]}
        onPress={isNavigating ? stopNavigation : startNavigation}
        accessibilityRole="button"
        accessibilityLabel={isNavigating ? "Stop Navigation" : "Start Navigation"}
      >
        <Text style={styles.buttonText}>{isNavigating ? 'Stop Navigation' : 'Start Navigation'}</Text>
      </TouchableOpacity>

      {destination && currentInstruction && currentInstruction !== "Route Error" && (
        <View style={styles.instructionPanel} accessibilityRole="alert" accessibilityLabel={`Next step: ${currentInstruction}`}>
          <Text style={styles.instructionLabel}>Next Step:</Text>
          <Text style={styles.instructionText}>{currentInstruction}</Text>
        </View>
      )}

      <Text style={styles.locationText} accessibilityRole="text" accessibilityLabel={`Current Location: ${currentLocation ? currentLocation.label : 'Waiting'}`}>
        {currentLocation ? currentLocation.label : 'Waiting for location…'}
      </Text>

      <View style={styles.confidenceContainer} accessible={false}>
        <View style={styles.confidenceBarBg}>
          <View style={[styles.confidenceBarFill, { width: `${confidencePct}%` }]} />
        </View>
        <Text style={styles.confidenceText}>{confidencePct}%</Text>
      </View>

      <View style={styles.mapContainer} accessibilityRole="image" accessibilityLabel="Visual floor plan map">
        <Svg width={mapWidth} height={mapHeight}>
          <Rect x="0" y="0" width={mapWidth} height={mapHeight} fill="#1e1e1e" rx="15" />
          {data?.fingerprints.filter(fp => fp.venueId === data.activeVenueId).map(fp => (
            <Circle key={fp.id} cx={toSvgX(fp.x)} cy={toSvgY(fp.y)} r="3" fill="#555" />
          ))}
          {currentLocation && (
            <Circle cx={toSvgX(currentLocation.x)} cy={toSvgY(currentLocation.y)} r="8" fill="#007AFF" stroke="#fff" strokeWidth="2" />
          )}
        </Svg>
      </View>
      {/* NEW: The Silent Vision AI */}
      <ObstacleDetector isActive={isNavigating} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', padding: 20 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 15, marginTop: 40, alignSelf: 'center' },

  voiceButton: { width: '100%', maxWidth: 400, backgroundColor: '#5E5CE6', padding: 25, borderRadius: 15, alignItems: 'center', marginBottom: 20, shadowColor: '#5E5CE6', shadowOpacity: 0.5, shadowRadius: 10, elevation: 5 },
  voiceButtonActive: { backgroundColor: '#FF453A' },
  voiceButtonText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },

  destinationContainer: { width: '100%', maxWidth: 400, marginBottom: 20 },
  destinationTitle: { color: '#aaa', fontSize: 16, marginBottom: 10 },
  destinationScroll: { flexDirection: 'row' },
  destButton: { backgroundColor: '#333', paddingVertical: 10, paddingHorizontal: 15, borderRadius: 20, marginRight: 10 },
  destButtonActive: { backgroundColor: '#34C759' },
  destButtonClear: { backgroundColor: '#ff3b30' },
  destButtonText: { color: '#fff', fontWeight: 'bold' },
  instructionPanel: { width: '100%', maxWidth: 400, backgroundColor: '#007AFF20', borderColor: '#007AFF', borderWidth: 2, padding: 15, borderRadius: 10, marginBottom: 20 },
  instructionLabel: { color: '#007AFF', fontSize: 14, fontWeight: 'bold', marginBottom: 5 },
  instructionText: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  button: { width: '100%', maxWidth: 400, padding: 16, borderRadius: 12, alignItems: 'center', marginBottom: 20 },
  buttonStart: { backgroundColor: '#007AFF' },
  buttonStop: { backgroundColor: '#ff3b30' },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  locationText: { color: '#fff', fontSize: 24, fontWeight: '600', textAlign: 'center', marginBottom: 12 },
  confidenceContainer: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 400, marginBottom: 28 },
  confidenceBarBg: { flex: 1, height: 8, backgroundColor: '#2a2a2a', borderRadius: 4, overflow: 'hidden', marginRight: 12 },
  confidenceBarFill: { height: '100%', backgroundColor: '#34C759', borderRadius: 4 },
  confidenceText: { color: '#34C759', fontSize: 16, fontWeight: '700', width: 48, textAlign: 'right' },
  mapContainer: { width: 300, height: 300, borderRadius: 15, overflow: 'hidden', backgroundColor: '#1e1e1e', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 10, elevation: 5, alignSelf: 'center' }
});