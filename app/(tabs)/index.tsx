import { Fingerprint, loadData, saveData, StorageData } from '@/src/storage';
import { scanWifi } from '@/src/WifiScanner';
import * as Location from 'expo-location';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

// Import our new sensor fusion hook! (Make sure this path matches where you saved it)
import { useSensorFusion } from '@/src/useSensorFusion';

export default function IndexScreen() {
  const [data, setData] = useState<StorageData | null>(null);
  const [label, setLabel] = useState('');
  const [x, setX] = useState<number | null>(null);
  const [y, setY] = useState<number | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<string | null>(null);

  // Initialize the sensors
  const { heading, direction, steps } = useSensorFusion();

  useEffect(() => {
    loadData().then(setData);
    (async () => {
      await Location.requestForegroundPermissionsAsync();
    })();
  }, []);

  const handleMapPress = (evt: any) => {
    const locX = evt.nativeEvent.locationX;
    const locY = evt.nativeEvent.locationY;
    const mapWidth = 300;
    const mapHeight = 300;

    // Calculate percentage based on 300x300 fixed map container
    const pctX = (locX / mapWidth) * 100;
    const pctY = (locY / mapHeight) * 100;

    setX(pctX);
    setY(pctY);
  };

  const handleScanAndSave = async () => {
    if (!label || x === null || y === null) {
      Alert.alert('Error', 'Please enter a label and tap on the map to set a location.');
      return;
    }
    if (!data || !data.activeVenueId) {
      Alert.alert('Error', 'No active venue found');
      return;
    }

    setIsScanning(true);
    let totalAPs = 0;
    const NUM_SCANS = 8;
    const fingerprintsToSave: Fingerprint[] = [];

    for (let i = 1; i <= NUM_SCANS; i++) {
      setScanProgress(`Scan ${i} of ${NUM_SCANS} in progress...`);
      let networks: any[] = [];
      try {
        networks = await scanWifi();
      } catch (e) {
        console.error('Scan error:', e);
      }

      if (networks && networks.length > 0) {
        const signals: Record<string, number> = {};
        networks.forEach((n: any) => {
          signals[n.BSSID] = n.level;
        });
        totalAPs += networks.length;

        const newFingerprint: Fingerprint = {
          id: Date.now().toString() + '-' + i,
          venueId: data.activeVenueId,
          label,
          x,
          y,
          signals,
          timestamp: Date.now(),
        };
        fingerprintsToSave.push(newFingerprint);
        setScanProgress(`Scan ${i} of ${NUM_SCANS} saved — ${networks.length} APs detected`);
      } else {
        setScanProgress(`Scan ${i} of ${NUM_SCANS} failed — 0 APs detected`);
      }

      // Wait 2 seconds between scans to give Android's WiFi limits a chance to pull new samples
      if (i < NUM_SCANS) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    setIsScanning(false);

    if (fingerprintsToSave.length === 0) {
      Alert.alert('Error', 'No WiFi networks found in any scan. Please verify permissions or turn on WiFi.');
      setScanProgress(null);
      return;
    }

    const newData = { ...data, fingerprints: [...data.fingerprints, ...fingerprintsToSave] };
    await saveData(newData);
    setData(newData);

    const avgAPs = Math.round(totalAPs / fingerprintsToSave.length);
    Alert.alert('Success', `All ${fingerprintsToSave.length} scans saved! Average ${avgAPs} APs per scan.`);

    setScanProgress(null);
    setLabel('');
    setX(null);
    setY(null);
  };

  if (!data) return <ActivityIndicator style={{ marginTop: 50 }} />;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ alignItems: 'center', paddingBottom: 40 }}>
      <Text style={styles.title}>Survey Room</Text>
      <Text style={styles.subtitle}>Venue: {data.venues.find(v => v.id === data.activeVenueId)?.name || 'Unknown'}</Text>

      {/* --- NEW SENSOR DISPLAY PANEL --- */}
      <View style={styles.sensorCard}>
        <Text style={styles.sensorTitle}>Live Sensors</Text>
        <View style={styles.sensorRow}>
          <Text style={styles.sensorLabel}>Facing:</Text>
          <Text style={styles.sensorValue}>{direction} ({heading}°)</Text>
        </View>
        <View style={styles.sensorRow}>
          <Text style={styles.sensorLabel}>Steps Taken:</Text>
          <Text style={styles.sensorValue}>{steps}</Text>
        </View>
      </View>
      {/* -------------------------------- */}

      <View style={styles.card}>
        <TextInput style={styles.input} placeholder="Location Label (e.g. Kitchen)" placeholderTextColor="#888" value={label} onChangeText={setLabel} />

        <Text style={styles.instruction}>Tap on the floor plan to set coordinates:</Text>
        <View style={styles.mapContainer}>
          <Pressable onPress={handleMapPress} style={styles.mapPressable}>
            <Image
              source={{ uri: 'https://via.placeholder.com/600x600.png?text=Floor+Plan' }}
              style={styles.mapImage}
              resizeMode="cover"
            />
            {x !== null && y !== null && (
              <View
                style={[
                  styles.dot,
                  { left: `${x}%`, top: `${y}%`, transform: [{ translateX: -8 }, { translateY: -8 }] }
                ]}
              />
            )}
          </Pressable>
        </View>

        <Text style={styles.coordinateText}>
          {x !== null && y !== null ? `Selected: X ${x.toFixed(1)}%, Y ${y.toFixed(1)}%` : 'No location selected'}
        </Text>

        <TouchableOpacity style={styles.button} onPress={handleScanAndSave} disabled={isScanning}>
          <Text style={styles.buttonText}>{isScanning ? 'Scanning...' : 'Scan & Save'}</Text>
        </TouchableOpacity>

        {scanProgress && (
          <Text style={styles.progressText}>{scanProgress}</Text>
        )}

        <Text style={styles.stats}>Total Fingerprints: {data.fingerprints.filter(fp => fp.venueId === data.activeVenueId).length}</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', padding: 20 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 5, marginTop: 40, alignSelf: 'center' },
  subtitle: { fontSize: 16, color: '#aaa', marginBottom: 15, alignSelf: 'center' },

  // New styles for the sensor panel
  sensorCard: { backgroundColor: '#1e1e1e', padding: 15, borderRadius: 10, borderWidth: 1, borderColor: '#333', width: '100%', maxWidth: 400, alignSelf: 'center', marginBottom: 20 },
  sensorTitle: { color: '#007AFF', fontSize: 16, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' },
  sensorRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  sensorLabel: { color: '#bbb', fontSize: 16 },
  sensorValue: { color: '#4CAF50', fontSize: 16, fontWeight: 'bold' },

  card: { backgroundColor: '#1e1e1e', padding: 20, borderRadius: 15, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, width: '100%', maxWidth: 400, alignSelf: 'center' },
  input: { backgroundColor: '#2a2a2a', color: '#fff', padding: 15, borderRadius: 10, marginBottom: 15, fontSize: 16 },
  instruction: { color: '#bbb', marginBottom: 10, fontSize: 14 },
  mapContainer: { width: 300, height: 300, alignSelf: 'center', backgroundColor: '#333', borderRadius: 10, overflow: 'hidden', marginBottom: 15 },
  mapPressable: { width: '100%', height: '100%', position: 'relative' },
  mapImage: { width: '100%', height: '100%', opacity: 0.5 },
  dot: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: '#007AFF', borderWidth: 2, borderColor: '#fff' },
  coordinateText: { color: '#888', textAlign: 'center', marginBottom: 15, fontSize: 14 },
  button: { backgroundColor: '#007AFF', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  progressText: { color: '#34C759', marginTop: 15, textAlign: 'center', fontWeight: 'bold', fontSize: 15 },
  stats: { color: '#888', marginTop: 15, textAlign: 'center' }
});