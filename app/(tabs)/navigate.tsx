import { PredictionSmoother } from '@/src/knn';
import { ObstacleDetector } from '@/src/ObstacleDetector';
import { calculateRoute, getAvailableDestinations } from '@/src/pathfinding';
import { loadData, StorageData } from '@/src/storage';
import { useSensorFusion } from '@/src/useSensorFusion';
import { scanWifi } from '@/src/WifiScanner';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const MAP_SIZE = Math.min(SCREEN_W - 40, 320);

export default function NavigateScreen() {
  const router = useRouter();
  const [data, setData] = useState<StorageData | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentLocation, setCurrentLocation] = useState<{
    label: string; x: number; y: number; confidence: number
  } | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const [currentInstruction, setCurrentInstruction] = useState<string | null>(null);
  const [activeRoute, setActiveRoute] = useState<string[]>([]);
  const [selectionIndex, setSelectionIndex] = useState<number | null>(null);

  const { heading } = useSensorFusion();
  const lastSpokenLabel = useRef<string | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const ttsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const smootherRef = useRef(new PredictionSmoother());
  const currentLocationRef = useRef<{ label: string; x: number; y: number; confidence: number } | null>(null);
  const currentInstructionRef = useRef<string | null>(null);
  const headingRef = useRef<number>(0);
  const isNavigatingRef = useRef(false);
  const selectionIndexRef = useRef<number | null>(null);
  const availableDestsRef = useRef<string[]>([]);
  const dataRef = useRef<StorageData | null>(null);
  const destinationRef = useRef<string | null>(null);

  useEffect(() => { currentLocationRef.current = currentLocation; }, [currentLocation]);
  useEffect(() => { currentInstructionRef.current = currentInstruction; }, [currentInstruction]);
  useEffect(() => { headingRef.current = heading; }, [heading]);
  useEffect(() => { isNavigatingRef.current = isNavigating; }, [isNavigating]);
  useEffect(() => { dataRef.current = data; }, [data]);
  useEffect(() => { destinationRef.current = destination; }, [destination]);
  useEffect(() => {
    availableDestsRef.current = data
      ? getAvailableDestinations(
        data.fingerprints.filter(fp => fp.label !== '__DIR__'),
        data.activeVenueId
      )
      : [];
  }, [data]);

  const speak = (text: string) => {
    Speech.stop();
    Speech.speak(text, { rate: 1.1, language: 'en' });
  };

  const updateSelection = (idx: number | null) => {
    setSelectionIndex(idx);
    selectionIndexRef.current = idx;
  };

  useFocusEffect(
    useCallback(() => {
      loadData().then(d => { setData(d); dataRef.current = d; });
      setTimeout(() => {
        speak(
          'Navigation Active. ' +
          'Swipe down to browse destinations. ' +
          'Double tap to select. ' +
          'Swipe right to start. ' +
          'Long press for all controls.'
        );
      }, 500);
      return () => {
        stopNavigation();
        Speech.stop();
      };
    }, [])
  );

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 30 || Math.abs(gs.dy) > 30,
      onPanResponderRelease: (_, gs) => {
        const { dx, dy } = gs;
        if (Math.abs(dx) > Math.abs(dy)) {
          if (dx > 0) {
            if (!isNavigatingRef.current) {
              updateSelection(null);
              startNavigation();
            } else {
              speak('Navigation is already running.');
            }
          } else {
            updateSelection(null);
            if (isNavigatingRef.current) {
              stopNavigation();
              speak('Navigation stopped.');
            } else {
              speak('Navigation is not running.');
            }
          }
        } else {
          if (dy < 0) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.navigate('/');
          } else {
            const dests = availableDestsRef.current;
            if (dests.length === 0) {
              speak('No destinations available on this map.');
              return;
            }
            let nextIndex = 0;
            if (selectionIndexRef.current !== null) {
              nextIndex = (selectionIndexRef.current + 1) % dests.length;
            }
            updateSelection(nextIndex);
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            speak(`${dests[nextIndex]}. Double tap to select.`);
          }
        }
      }
    })
  ).current;

  let lastTap = 0;
  const handlePress = () => {
    const now = Date.now();
    if (now - lastTap < 300) {
      if (selectionIndexRef.current !== null) {
        const chosenDest = availableDestsRef.current[selectionIndexRef.current];
        setDestination(chosenDest);
        destinationRef.current = chosenDest;
        updateSelection(null);

        if (dataRef.current && currentLocationRef.current) {
          const safeLoc = currentLocationRef.current.label.toLowerCase().replace(/\s+/g, '');
          const safeDest = chosenDest.toLowerCase().replace(/\s+/g, '');
          const result = calculateRoute(
            safeLoc, safeDest, headingRef.current,
            dataRef.current.fingerprints, dataRef.current.edges,
            dataRef.current.activeVenueId, dataRef.current.stepMultiplier
          );
          setActiveRoute(result.route);
          if (result.instructions?.length > 0) {
            setCurrentInstruction(result.instructions[0]);
          }
        }

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        speak(`Destination set to ${chosenDest}. Swipe right to start navigation.`);
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        speak('Swipe down to browse destinations, then double tap to select.');
      }
    } else {
      if (selectionIndexRef.current !== null) {
        speak(`${availableDestsRef.current[selectionIndexRef.current]}. Double tap to select.`);
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (currentInstructionRef.current) {
          speak(currentInstructionRef.current);
        } else if (currentLocationRef.current) {
          speak(`You are currently at ${currentLocationRef.current.label}.`);
        } else {
          speak(isNavigatingRef.current
            ? 'Scanning your location...'
            : 'Navigation paused. Swipe right to start.');
        }
      }
    }
    lastTap = now;
  };

  const announceGestures = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    speak(
      'Gesture Menu. ' +
      'Swipe down to browse destinations. ' +
      'Double tap to lock destination. ' +
      'Swipe right to start navigation. ' +
      'Swipe left to stop. ' +
      'Swipe up to return to Hub. ' +
      'Single tap to repeat current step.'
    );
  };

  const startNavigation = () => {
    setIsNavigating(true);
    speak('Navigation started. Scanning your location now.');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  };

  const stopNavigation = () => {
    setIsNavigating(false);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (ttsTimerRef.current) clearInterval(ttsTimerRef.current);
    lastSpokenLabel.current = null;
    smootherRef.current.reset();
    setDestination(null);
    destinationRef.current = null;
    setCurrentInstruction(null);
    setActiveRoute([]);
  };

  const handleLocationUpdate = (locLabel: string) => {
    if (locLabel === lastSpokenLabel.current) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Vibration.vibrate(100);
    lastSpokenLabel.current = locLabel;

    const currentDest = destinationRef.current;
    const currentData = dataRef.current;

    if (currentDest && currentData) {
      const safeLoc = locLabel.toLowerCase().replace(/\s+/g, '');
      const safeDest = currentDest.toLowerCase().replace(/\s+/g, '');
      const routeResult = calculateRoute(
        safeLoc, safeDest, headingRef.current,
        currentData.fingerprints, currentData.edges,
        currentData.activeVenueId, currentData.stepMultiplier
      );

      if (routeResult.route.length > 0) {
        setActiveRoute(routeResult.route);
      }

      if (routeResult.instructions?.length > 0) {
        speak(routeResult.instructions[0]);
        setCurrentInstruction(routeResult.instructions[0]);
      } else if (safeLoc === safeDest) {
        speak('You have arrived at your destination.');
        setCurrentInstruction('You have arrived!');
        setActiveRoute([]);
        Vibration.vibrate([100, 100, 100, 100, 300]);
        setDestination(null);
        destinationRef.current = null;
        stopNavigation();
      } else {
        speak(`You are at ${locLabel}. No path found to ${currentDest}. Try connecting rooms in Builder.`);
        setCurrentInstruction('No path found. Add edges in Builder.');
        setActiveRoute([]);
      }
    } else {
      speak(locLabel);
      setCurrentInstruction(null);
    }
  };

  const scanLoop = async () => {
    if (!isNavigatingRef.current) return;
    try {
      const networks = await scanWifi();
      const currentData = dataRef.current;
      if (networks && currentData) {
        const activeFp = currentData.fingerprints.filter(
          fp => fp.venueId === currentData.activeVenueId && fp.label !== '__DIR__'
        );
        if (activeFp.length > 0) {
          const signals: Record<string, number> = {};
          networks.forEach(n => { signals[n.BSSID] = n.level; });
          const prediction = smootherRef.current.getSmoothedPrediction(signals, activeFp, 5);
          if (prediction) {
            setCurrentLocation(prediction);
            handleLocationUpdate(prediction.label);
          }
        }
      }
    } catch (e) { console.warn(e); }
    if (isNavigatingRef.current) timerRef.current = setTimeout(scanLoop, 1000);
  };

  useEffect(() => {
    if (isNavigating) {
      scanLoop();
      ttsTimerRef.current = setInterval(() => {
        const inst = currentInstructionRef.current;
        const loc = currentLocationRef.current;
        if (destinationRef.current && inst && inst !== 'Route Error' && inst !== 'No path found. Add edges in Builder.') {
          Speech.speak(inst);
        } else if (loc && !destinationRef.current) {
          Speech.speak(`Current location: ${loc.label}`);
        }
      }, 8000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (ttsTimerRef.current) clearInterval(ttsTimerRef.current);
    };
  }, [isNavigating]);

  // MAP RENDERING LOGIC
  const activeFp = data?.fingerprints.filter(fp => fp.venueId === data.activeVenueId && fp.label !== '__DIR__') ?? [];
  let maxX = 10, maxY = 10, minX = 0, minY = 0;
  if (activeFp.length > 0) {
    maxX = Math.max(...activeFp.map(f => f.x), 10);
    maxY = Math.max(...activeFp.map(f => f.y), 10);
    minX = Math.min(...activeFp.map(f => f.x), 0);
    minY = Math.min(...activeFp.map(f => f.y), 0);
  }
  const pad = 2;
  const rangeX = maxX - minX + pad * 2;
  const rangeY = maxY - minY + pad * 2;
  const toSvgX = (x: number) => ((x - minX + pad) / rangeX) * MAP_SIZE;
  const toSvgY = (y: number) => ((y - minY + pad) / rangeY) * MAP_SIZE;

  const labelPositions: Record<string, { x: number; y: number }> = {};
  activeFp.forEach(fp => {
    if (!labelPositions[fp.label]) labelPositions[fp.label] = { x: 0, y: 0 };
    labelPositions[fp.label].x += fp.x;
    labelPositions[fp.label].y += fp.y;
  });
  const labelCounts: Record<string, number> = {};
  activeFp.forEach(fp => { labelCounts[fp.label] = (labelCounts[fp.label] || 0) + 1; });
  Object.keys(labelPositions).forEach(label => {
    labelPositions[label].x /= labelCounts[label];
    labelPositions[label].y /= labelCounts[label];
  });

  const activeRouteSet = new Set(activeRoute);
  const confidencePct = currentLocation ? Math.round(currentLocation.confidence * 100) : 0;
  const availableDestinations = data ? getAvailableDestinations(data.fingerprints.filter(fp => fp.label !== '__DIR__'), data.activeVenueId) : [];

  return (
    <View style={styles.container}>
      {/* 1. CAMERA BACKGROUND LAYER (Absolutely fills the screen behind the UI) */}
      <View style={StyleSheet.absoluteFill}>
        <ObstacleDetector isActive={isNavigating} />
      </View>

      {/* 2. SEMI-TRANSPARENT UI OVERLAY */}
      <View style={styles.uiOverlay}>

        {/* GESTURE OVERLAY — top 60% */}
        <View style={styles.gestureOverlay} {...panResponder.panHandlers}>
          <Pressable style={styles.fullScreenButton} onPress={handlePress} onLongPress={announceGestures} delayLongPress={800}>
            <View style={[styles.circle, isNavigating ? styles.circleActive : styles.circleIdle]}>
              <View style={styles.verticalLine} />
              <View style={styles.horizontalLine} />
              <View style={[styles.centerDot, selectionIndex !== null && { backgroundColor: '#FF3B30' }]} />

              <Text style={[styles.dirLabel, styles.topLabel]}>⬆ HUB</Text>
              <Text style={[styles.dirLabel, styles.leftLabel]}>⬅ STOP</Text>
              <Text style={[styles.dirLabel, styles.rightLabel]}>START ➡</Text>
              <Text style={[styles.dirLabel, styles.bottomLabel, selectionIndex !== null && { color: '#FF3B30' }]}>⬇ DEST</Text>

              <View style={styles.statusBox}>
                <Text style={styles.statusLabel}>
                  {selectionIndex !== null ? 'SELECTING' : isNavigating ? 'GOING TO' : 'DESTINATION'}
                </Text>
                <Text style={[styles.statusDest, selectionIndex !== null && { color: '#FF3B30' }]}>
                  {selectionIndex !== null ? availableDestinations[selectionIndex] : (destination || '---')}
                </Text>
              </View>
            </View>
          </Pressable>
        </View>

        {/* INFO PANEL */}
        <View style={styles.infoPanel} pointerEvents="none">
          <View style={styles.locRow}>
            <View style={styles.locCard}>
              <Text style={styles.locLabel}>YOU ARE AT</Text>
              <Text style={styles.locValue} numberOfLines={1}>{currentLocation?.label ?? '---'}</Text>
              <Text style={styles.locConf}>{confidencePct}% confidence</Text>
            </View>
            {currentInstruction && (
              <View style={styles.instrCard}>
                <Text style={styles.locLabel}>NEXT STEP</Text>
                <Text style={styles.instrText} numberOfLines={3}>{currentInstruction}</Text>
              </View>
            )}
          </View>
        </View>

        {/* MAP SCROLLVIEW */}
        <ScrollView style={styles.bottomScroll} contentContainerStyle={styles.bottomContent} pointerEvents="box-none">
          <View style={[styles.mapContainer, { width: MAP_SIZE, height: MAP_SIZE }]}>
            <Svg width={MAP_SIZE} height={MAP_SIZE}>
              <Rect x="0" y="0" width={MAP_SIZE} height={MAP_SIZE} fill="rgba(0,0,0,0.7)" rx="12" />

              {/* ALL EDGES */}
              {data?.edges.filter(e => e.venueId === data.activeVenueId).map(e => {
                const fromPos = labelPositions[e.fromNodeLabel];
                const toPos = labelPositions[e.toNodeLabel];
                if (!fromPos || !toPos) return null;
                return (
                  <Line key={e.id} x1={toSvgX(fromPos.x)} y1={toSvgY(fromPos.y)} x2={toSvgX(toPos.x)} y2={toSvgY(toPos.y)} stroke="#1a3a2a" strokeWidth="1.5" />
                );
              })}

              {/* ACTIVE ROUTE */}
              {activeRoute.length > 1 && activeRoute.slice(0, -1).map((nodeLabel, i) => {
                const nextLabel = activeRoute[i + 1];
                const fromPos = labelPositions[nodeLabel];
                const toPos = labelPositions[nextLabel];
                if (!fromPos || !toPos) return null;
                return (
                  <Line key={`route-${i}`} x1={toSvgX(fromPos.x)} y1={toSvgY(fromPos.y)} x2={toSvgX(toPos.x)} y2={toSvgY(toPos.y)} stroke="#00FF88" strokeWidth="3" strokeDasharray="6,3" />
                );
              })}

              {/* FINGERPRINT DOTS */}
              {activeFp.map(fp => {
                const isOnRoute = activeRouteSet.has(fp.label);
                const isCurrentLoc = fp.label === currentLocation?.label;
                return (
                  <Circle key={fp.id} cx={toSvgX(fp.x)} cy={toSvgY(fp.y)} r={isCurrentLoc ? 0 : isOnRoute ? 4 : 2} fill={isOnRoute ? '#00AA55' : '#1a2a1a'} opacity={isOnRoute ? 1 : 0.5} />
                );
              })}

              {/* LABEL NODES */}
              {Object.entries(labelPositions).map(([label, pos]) => {
                const isCurrentLoc = label === currentLocation?.label;
                const isOnRoute = activeRouteSet.has(label);
                const isDestination = label === destination;
                const r = isCurrentLoc ? 10 : isDestination ? 8 : isOnRoute ? 6 : 4;
                const fill = isCurrentLoc ? '#00FF88' : isDestination ? '#FF9500' : isOnRoute ? '#00CC66' : '#333';
                return (
                  <React.Fragment key={label}>
                    {isCurrentLoc && <Circle cx={toSvgX(pos.x)} cy={toSvgY(pos.y)} r={18} fill="rgba(0,255,136,0.12)" />}
                    <Circle cx={toSvgX(pos.x)} cy={toSvgY(pos.y)} r={r} fill={fill} />
                    {(isCurrentLoc || isDestination || isOnRoute) && (
                      <SvgText x={toSvgX(pos.x)} y={toSvgY(pos.y) - r - 4} fontSize="9" fill={isCurrentLoc ? '#00FF88' : isDestination ? '#FF9500' : '#00AA55'} textAnchor="middle" fontWeight="bold">
                        {label.length > 10 ? label.substring(0, 10) + '..' : label}
                      </SvgText>
                    )}
                  </React.Fragment>
                );
              })}

              {/* DESTINATION STAR */}
              {destination && labelPositions[destination] && (
                <Circle cx={toSvgX(labelPositions[destination].x)} cy={toSvgY(labelPositions[destination].y)} r={12} fill="none" stroke="#FF9500" strokeWidth="2" strokeDasharray="4,2" />
              )}
            </Svg>
          </View>
        </ScrollView>

      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  uiOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)' }, // Dark tint so camera is visible but text is readable
  gestureOverlay: { height: SCREEN_H * 0.52, width: '100%', zIndex: 10 },
  fullScreenButton: { flex: 1, justifyContent: 'center', alignItems: 'center', width: '100%', height: '100%' },
  circle: {
    width: SCREEN_W * 0.8, height: SCREEN_W * 0.8, borderRadius: SCREEN_W * 0.5,
    backgroundColor: 'rgba(10,10,10,0.8)', borderWidth: 3, justifyContent: 'center', alignItems: 'center',
    position: 'relative', elevation: 10,
  },
  circleIdle: { borderColor: '#222' },
  circleActive: { borderColor: '#00E5FF' },
  verticalLine: { position: 'absolute', width: 1, height: '100%', backgroundColor: '#222' },
  horizontalLine: { position: 'absolute', width: '100%', height: 1, backgroundColor: '#222' },
  centerDot: { position: 'absolute', width: 14, height: 14, borderRadius: 7, backgroundColor: '#333', zIndex: 5 },
  dirLabel: { color: '#00E5FF', fontSize: 13, fontWeight: '900', letterSpacing: 1, position: 'absolute', backgroundColor: '#0a0a0a', paddingHorizontal: 6 },
  topLabel: { top: 24 }, bottomLabel: { bottom: 24 }, leftLabel: { left: 16 }, rightLabel: { right: 16 },
  statusBox: { position: 'absolute', alignItems: 'center', backgroundColor: 'transparent', padding: 8 },
  statusLabel: { color: '#aaa', fontSize: 9, letterSpacing: 2, fontWeight: '700', marginBottom: 4 },
  statusDest: { color: '#FFF', fontSize: 18, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  infoPanel: { paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#111' },
  locRow: { flexDirection: 'row', gap: 10 },
  locCard: { flex: 1, backgroundColor: 'rgba(10,10,10,0.8)', borderWidth: 1, borderColor: '#1a3a2a', borderRadius: 10, padding: 12 },
  instrCard: { flex: 1.2, backgroundColor: 'rgba(10,10,10,0.8)', borderWidth: 1, borderColor: '#00E5FF22', borderRadius: 10, padding: 12 },
  locLabel: { color: '#00FF88', fontSize: 9, letterSpacing: 3, fontWeight: '700', marginBottom: 4 },
  locValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  locConf: { color: '#aaa', fontSize: 11, marginTop: 2 },
  instrText: { color: '#00E5FF', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  bottomScroll: { flex: 1 },
  bottomContent: { alignItems: 'center', paddingBottom: 20, paddingTop: 10 },
  mapContainer: { borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#1a3a2a', marginBottom: 10 },
});