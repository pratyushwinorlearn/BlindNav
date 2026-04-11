import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { loadData, StorageData } from '@/src/storage';
import { crossValidate } from '@/src/knn';
import { useFocusEffect } from 'expo-router';

export default function TrainScreen() {
  const [data, setData] = useState<StorageData | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [isTraining, setIsTraining] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadData().then(setData);
      setAccuracy(null);
    }, [])
  );

  const handleTrain = () => {
    if (!data) return;
    setIsTraining(true);
    setTimeout(() => {
      const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);
      const score = crossValidate(activeFp, 3);
      setAccuracy(score);
      setIsTraining(false);
    }, 500); // simulate some work
  };

  if (!data) return <ActivityIndicator style={{marginTop: 50}}/>;
  const activeFp = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);

  const labelCounts = activeFp.reduce((acc, curr) => {
    acc[curr.label] = (acc[curr.label] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{paddingVertical: 40}}>
      <Text style={styles.title}>KNN Training</Text>
      <Text style={styles.subtitle}>Venue: {data.venues.find(v => v.id === data.activeVenueId)?.name || 'Unknown'}</Text>
      
      <View style={styles.card}>
        <Text style={styles.info}>Total Fingerprints: {activeFp.length}</Text>
        
        <View style={styles.breakdownBox}>
          <Text style={styles.breakdownTitle}>Data Distribution:</Text>
          {Object.entries(labelCounts).length === 0 ? (
            <Text style={styles.breakdownItem}>No fingerprints generated yet.</Text>
          ) : (
            Object.entries(labelCounts).map(([lbl, count]) => (
              <View key={lbl} style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>{lbl}</Text>
                <Text style={styles.breakdownCount}>{count}</Text>
              </View>
            ))
          )}
        </View>
        
        {accuracy !== null && (
          <View style={styles.resultBox}>
            <Text style={styles.resultLabel}>Cross-Validation Accuracy</Text>
            <Text style={styles.resultValue}>{accuracy}%</Text>
          </View>
        )}

        <TouchableOpacity style={styles.button} onPress={handleTrain} disabled={isTraining || activeFp.length < 2}>
          <Text style={styles.buttonText}>{isTraining ? 'Evaluating...' : 'Train & Evaluate Model'}</Text>
        </TouchableOpacity>
        {activeFp.length < 2 && <Text style={styles.warning}>Need at least 2 fingerprints to evaluate.</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212', paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginBottom: 5, textAlign: 'center' },
  subtitle: { fontSize: 16, color: '#aaa', marginBottom: 30, textAlign: 'center' },
  card: { backgroundColor: '#1e1e1e', padding: 20, borderRadius: 15 },
  info: { color: '#ccc', fontSize: 16, marginBottom: 20, textAlign: 'center' },
  breakdownBox: { backgroundColor: '#2a2a2a', padding: 15, borderRadius: 10, marginBottom: 20 },
  breakdownTitle: { color: '#fff', fontWeight: 'bold', fontSize: 16, marginBottom: 10 },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: '#333' },
  breakdownLabel: { color: '#aaa', fontSize: 15 },
  breakdownCount: { color: '#4da6ff', fontSize: 15, fontWeight: 'bold' },
  breakdownItem: { color: '#888', fontStyle: 'italic' },
  button: { backgroundColor: '#34C759', padding: 15, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  resultBox: { backgroundColor: '#2a2a2a', padding: 20, borderRadius: 10, alignItems: 'center', marginBottom: 20 },
  resultLabel: { color: '#aaa', fontSize: 14, marginBottom: 5 },
  resultValue: { color: '#fff', fontSize: 48, fontWeight: 'bold' },
  warning: { color: '#ff3b30', marginTop: 10, textAlign: 'center' }
});
