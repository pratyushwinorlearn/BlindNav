import * as Location from 'expo-location';
import WifiManager from 'react-native-wifi-reborn';

export interface WifiNetwork {
  BSSID: string;
  level: number;
}

// Make sure this matches the IP your backend is running on
const BACKEND_URL = 'https://blind-nav-api.onrender.com'

// Buffer variables kept OUTSIDE the function so they persist between scans
const MAX_HISTORY = 3;
let signalBuffer: Record<string, number[]> = {};

export const scanWifi = async (): Promise<WifiNetwork[]> => {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') throw new Error('Location permission denied');

    // Force a new hardware scan instead of loading the stale cache
    const networks = await WifiManager.reScanAndLoadWifiList();

    return networks.map((n: any) => ({
      BSSID: n.BSSID,
      level: n.level
    }));
  } catch (error) {
    console.error('Error scanning WiFi:', error);
    return [];
  }
};

export const scanAndLocate = async (): Promise<{ location: string, x: number, y: number, confidence: number } | null> => {
  try {
    const networks = await scanWifi();

    if (networks.length === 0) {
      console.log('No networks found, falling back to backend scan');
      const response = await fetch(`${BACKEND_URL}/locate-and-scan`);
      return await response.json();
    }

    // 1. Add new signals to our rolling buffer
    networks.forEach(n => {
      if (!signalBuffer[n.BSSID]) {
        signalBuffer[n.BSSID] = [];
      }
      signalBuffer[n.BSSID].push(n.level);

      // Keep only the most recent scans (MAX_HISTORY)
      if (signalBuffer[n.BSSID].length > MAX_HISTORY) {
        signalBuffer[n.BSSID].shift();
      }
    });

    // 2. Calculate the moving average for each BSSID
    const smoothedSignals: Record<string, number> = {};
    for (const bssid in signalBuffer) {
      const levels = signalBuffer[bssid];
      const sum = levels.reduce((a, b) => a + b, 0);
      smoothedSignals[bssid] = Math.round(sum / levels.length);
    }

    // 3. Send the SMOOTHED signals to the backend
    const response = await fetch(`${BACKEND_URL}/locate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signals: smoothedSignals })
    });

    return await response.json();
  } catch (error) {
    console.error('Error:', error);
    return null;
  }
};