import { loadData, saveData, StorageData } from '@/src/storage';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function SettingsScreen() {
  const [data, setData] = useState<StorageData | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadData().then(setData);
      setTimeout(() => {
        Speech.speak(
          'Settings screen. ' +
          'Here you can manage your fingerprint data, ' +
          'adjust step calibration, ' +
          'and delete individual location labels.'
        );
      }, 500);
    }, [])
  );

  const handleClearData = () => {
    Speech.speak('Are you sure you want to delete all fingerprints? This cannot be undone.');
    Alert.alert('Clear All Data', 'Delete all fingerprints for this venue?', [
      { text: 'Cancel', style: 'cancel', onPress: () => Speech.speak('Cancelled.') },
      {
        text: 'Delete All', style: 'destructive',
        onPress: async () => {
          if (data) {
            await saveData({ ...data, fingerprints: [] });
            setData({ ...data, fingerprints: [] });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            Speech.speak('All fingerprints deleted.');
          }
        }
      }
    ]);
  };

  const handleDeleteLabel = (lbl: string) => {
    Speech.speak(`Delete ${lbl}?`);
    Alert.alert(`Delete "${lbl}"?`, `Remove all ${lbl} fingerprints?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          if (data) {
            const newData = {
              ...data,
              fingerprints: data.fingerprints.filter(
                fp => !(fp.venueId === data.activeVenueId && fp.label === lbl)
              )
            };
            await saveData(newData);
            setData(newData);
            Speech.speak(`${lbl} deleted.`);
          }
        }
      }
    ]);
  };

  const handleUpdateMultiplier = async (change: number) => {
    if (!data) return;
    let val = Math.round((data.stepMultiplier + change) * 10) / 10;
    val = Math.max(0.5, Math.min(2.0, val));
    const newData = { ...data, stepMultiplier: val };
    await saveData(newData);
    setData(newData);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Speech.speak(`Step multiplier set to ${val}`);
  };

  if (!data) return <View style={styles.container} />;

  const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
  const labelCounts = activeFp.reduce((acc, fp) => {
    acc[fp.label] = (acc[fp.label] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>SETTINGS</Text>

      {/* Venue info */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>VENUE</Text>
        <Text style={styles.cardInfo}>
          {data.venues.find(v => v.id === data.activeVenueId)?.name ?? 'Unknown'}
        </Text>
        <Text style={styles.cardSub}>{activeFp.length} fingerprints collected</Text>
      </View>

      {/* Step calibration */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>STEP CALIBRATION</Text>
        <Text style={styles.cardSub}>Adjust to match your walking stride</Text>
        <View style={styles.multiplierRow}>
          <TouchableOpacity
            style={styles.mulBtn}
            onPress={() => handleUpdateMultiplier(-0.1)}
            accessibilityLabel="Decrease step multiplier"
          >
            <Text style={styles.mulBtnText}>−</Text>
          </TouchableOpacity>
          <Text style={styles.mulValue}>{data.stepMultiplier.toFixed(1)}×</Text>
          <TouchableOpacity
            style={styles.mulBtn}
            onPress={() => handleUpdateMultiplier(0.1)}
            accessibilityLabel="Increase step multiplier"
          >
            <Text style={styles.mulBtnText}>+</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.mulPreview}>
          10 mapped steps = {Math.round(10 * data.stepMultiplier)} spoken steps
        </Text>
      </View>

      {/* Manage labels */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>MANAGE LABELS</Text>
        {Object.entries(labelCounts).length === 0 ? (
          <Text style={styles.cardSub}>No fingerprints yet.</Text>
        ) : (
          Object.entries(labelCounts).map(([lbl, count]) => (
            <View key={lbl} style={styles.labelRow}>
              <View style={styles.labelInfo}>
                <Text style={styles.labelName}>{lbl}</Text>
                <Text style={styles.labelCount}>{count} scans</Text>
              </View>
              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => handleDeleteLabel(lbl)}
                accessibilityLabel={`Delete ${lbl}`}
              >
                <Text style={styles.deleteBtnText}>DELETE</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      {/* API key */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>GROQ API KEY</Text>
        <TextInput
          style={styles.keyInput}
          placeholder="gsk_..."
          placeholderTextColor="#333"
          secureTextEntry
          value={data.groqApiKey ?? ''}
          onChangeText={async (v) => {
            const nd = { ...data, groqApiKey: v };
            await saveData(nd);
            setData(nd);
          }}
        />
      </View>

      {/* Danger zone */}
      <TouchableOpacity
        style={styles.dangerButton}
        onPress={handleClearData}
        accessibilityRole="button"
        accessibilityLabel="Clear all fingerprints"
      >
        <Text style={styles.dangerButtonText}>⚠ CLEAR ALL FINGERPRINTS</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  content: { padding: 20, paddingBottom: 60 },
  title: { color: '#00FF88', fontSize: 32, fontWeight: '900', letterSpacing: 6, marginTop: 40, marginBottom: 24 },

  card: {
    backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1a1a1a',
    borderRadius: 12, padding: 20, marginBottom: 16,
  },
  cardTitle: { color: '#555', fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 10 },
  cardInfo: { color: '#FFFFFF', fontSize: 20, fontWeight: '700', marginBottom: 4 },
  cardSub: { color: '#555', fontSize: 14 },

  multiplierRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', marginVertical: 16,
  },
  mulBtn: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#111', borderWidth: 1, borderColor: '#333',
    alignItems: 'center', justifyContent: 'center',
  },
  mulBtnText: { color: '#FFFFFF', fontSize: 28, fontWeight: '300' },
  mulValue: { color: '#00FF88', fontSize: 32, fontWeight: '900', marginHorizontal: 32 },
  mulPreview: { color: '#555', fontSize: 13, textAlign: 'center', marginTop: 4 },

  labelRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111', borderRadius: 10,
    padding: 14, marginBottom: 8,
  },
  labelInfo: { flex: 1 },
  labelName: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  labelCount: { color: '#555', fontSize: 13, marginTop: 2 },
  deleteBtn: {
    backgroundColor: '#1a0000', borderWidth: 1, borderColor: '#FF3B30',
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8,
  },
  deleteBtnText: { color: '#FF3B30', fontWeight: '700', fontSize: 12, letterSpacing: 1 },

  keyInput: {
    backgroundColor: '#111', color: '#FFFFFF',
    borderWidth: 1, borderColor: '#333',
    padding: 16, borderRadius: 10, fontSize: 16, marginTop: 10,
  },

  dangerButton: {
    backgroundColor: '#1a0000', borderWidth: 1, borderColor: '#FF3B30',
    padding: 20, borderRadius: 12, alignItems: 'center', marginTop: 8,
  },
  dangerButtonText: { color: '#FF3B30', fontSize: 16, fontWeight: '900', letterSpacing: 2 },
});