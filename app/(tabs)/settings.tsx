import { loadData, saveData, StorageData } from '@/src/storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function SettingsScreen() {
  const [data, setData] = useState<StorageData | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadData().then(setData);
    }, [])
  );

  const handleClearData = () => {
    Alert.alert('Clear Data', 'Are you sure you want to delete all fingerprints?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear All',
        style: 'destructive',
        onPress: async () => {
          if (data) {
            const newData = { ...data, fingerprints: [] };
            await saveData(newData);
            setData(newData);
            Alert.alert('Cleared', 'All fingerprints deleted.');
          }
        }
      }
    ]);
  };

  const handleDeleteLabel = (labelToDelete: string) => {
    Alert.alert(
      `Delete '${labelToDelete}'?`,
      `Are you sure you want to delete all fingerprints for ${labelToDelete}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (data) {
              const newData = {
                ...data,
                fingerprints: data.fingerprints.filter(
                  (fp) => !(fp.venueId === data.activeVenueId && fp.label === labelToDelete)
                )
              };
              await saveData(newData);
              setData(newData);
            }
          }
        }
      ]
    );
  };

  const handleSaveApiKey = async (newKey: string) => {
    if (data) {
      const newData = { ...data, groqApiKey: newKey };
      await saveData(newData);
      setData(newData);
    }
  };

  // NEW: Update Step Multiplier
  const handleUpdateMultiplier = async (change: number) => {
    if (data) {
      // Keep it between 0.5 and 2.0, rounded to 1 decimal
      let newValue = Math.round((data.stepMultiplier + change) * 10) / 10;
      if (newValue < 0.5) newValue = 0.5;
      if (newValue > 2.0) newValue = 2.0;

      const newData = { ...data, stepMultiplier: newValue };
      await saveData(newData);
      setData(newData);
    }
  };

  if (!data) return <View style={styles.container} />;

  const activeVenueFingerprints = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
  const labelCounts = activeVenueFingerprints.reduce((acc, curr) => {
    acc[curr.label] = (acc[curr.label] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 20 }}>
      <Text style={styles.title}>Settings</Text>

      {/* NEW: Step Calibration Card */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Step Calibration</Text>
        <Text style={styles.info}>Everyone's stride length is different. Adjust this multiplier so the app's directions match your physical body.</Text>

        <View style={styles.multiplierRow}>
          <TouchableOpacity onPress={() => handleUpdateMultiplier(-0.1)} style={styles.multiplierBtn}>
            <Text style={styles.multiplierBtnText}>-</Text>
          </TouchableOpacity>

          <Text style={styles.multiplierValue}>{data.stepMultiplier.toFixed(1)}x</Text>

          <TouchableOpacity onPress={() => handleUpdateMultiplier(0.1)} style={styles.multiplierBtn}>
            <Text style={styles.multiplierBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.previewBox}>
          <Text style={styles.previewText}>
            Preview: A hallway mapped as 10 steps will be spoken as <Text style={styles.previewHighlight}>{Math.round(10 * data.stepMultiplier)} steps</Text>.
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Current Venue</Text>
        <Text style={styles.info}>ID: {data.activeVenueId}</Text>
        <Text style={styles.info}>Name: {data.venues.find(v => v.id === data.activeVenueId)?.name || 'Unknown'}</Text>
        <Text style={styles.info}>Total Fingerprints: {activeVenueFingerprints.length}</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>External Services</Text>
        <Text style={styles.info}>Groq API Key (for turn-by-turn routing):</Text>
        <TextInput
          style={styles.keyInput}
          placeholder="gsk_..."
          placeholderTextColor="#888"
          secureTextEntry={true}
          value={data.groqApiKey || ''}
          onChangeText={handleSaveApiKey}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Manage Labels</Text>
        {Object.entries(labelCounts).length === 0 ? (
          <Text style={styles.info}>No fingerprints saved in this venue yet.</Text>
        ) : (
          Object.entries(labelCounts).map(([lbl, count]) => (
            <View key={lbl} style={styles.labelRow}>
              <View style={styles.labelInfo}>
                <Text style={styles.labelText}>{lbl}</Text>
                <Text style={styles.labelCount}>{count} scans</Text>
              </View>
              <TouchableOpacity
                style={styles.deleteLabelButton}
                onPress={() => handleDeleteLabel(lbl)}
              >
                <Text style={styles.deleteLabelButtonText}>Delete</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      <TouchableOpacity style={styles.dangerButton} onPress={handleClearData}>
        <Text style={styles.dangerButtonText}>Clear Venue Fingerprints</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212' },
  title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 20, marginTop: 40 },
  section: { backgroundColor: '#1e1e1e', padding: 20, borderRadius: 15, marginBottom: 20 },
  sectionTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 15 },
  info: { color: '#ccc', fontSize: 16, marginBottom: 5 },

  // New Styles for Step Calibration
  multiplierRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 20 },
  multiplierBtn: { backgroundColor: '#333', width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  multiplierBtnText: { color: '#fff', fontSize: 28, fontWeight: 'bold', lineHeight: 32 },
  multiplierValue: { color: '#34C759', fontSize: 28, fontWeight: 'bold', marginHorizontal: 30, width: 60, textAlign: 'center' },
  previewBox: { backgroundColor: '#2a2a2a', padding: 15, borderRadius: 10, marginTop: 5 },
  previewText: { color: '#aaa', fontSize: 15, fontStyle: 'italic', textAlign: 'center' },
  previewHighlight: { color: '#fff', fontWeight: 'bold' },

  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#2a2a2a', padding: 15, borderRadius: 10, marginBottom: 10 },
  labelInfo: { flex: 1 },
  labelText: { color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 5 },
  labelCount: { color: '#888', fontSize: 14 },
  deleteLabelButton: { backgroundColor: '#ff3b30', paddingVertical: 8, paddingHorizontal: 15, borderRadius: 8 },
  deleteLabelButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },

  dangerButton: { backgroundColor: '#8b0000', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  dangerButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  keyInput: { backgroundColor: '#2a2a2a', color: '#fff', padding: 15, borderRadius: 10, marginTop: 10, fontSize: 16 },
});