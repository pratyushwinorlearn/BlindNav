import { getAvailableDestinations } from '@/src/pathfinding';
import { downloadVenueFromCloud, Edge, fetchCloudVenues, loadData, publishVenueToCloud, saveData, StorageData } from '@/src/storage';
import { useSensorFusion } from '@/src/useSensorFusion';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function BuilderScreen() {
    const [data, setData] = useState<StorageData | null>(null);
    const [fromNode, setFromNode] = useState<string | null>(null);
    const [toNode, setToNode] = useState<string | null>(null);
    const [steps, setSteps] = useState<string>('5');

    const { heading } = useSensorFusion();
    const [lockedHeading, setLockedHeading] = useState<number | null>(null);

    // NEW: Cloud States
    const [isPublishing, setIsPublishing] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const [cloudMaps, setCloudMaps] = useState<any[]>([]);

    useFocusEffect(
        useCallback(() => {
            loadData().then(setData);
            loadCloudMaps();
        }, [])
    );

    const loadCloudMaps = async () => {
        try {
            const maps = await fetchCloudVenues();
            setCloudMaps(maps);
        } catch (e) {
            console.log("Could not load cloud maps yet.");
        }
    };

    const availableNodes = data ? getAvailableDestinations(data.fingerprints, data.activeVenueId) : [];

    const handleSaveEdge = async () => {
        if (!data || !data.activeVenueId) return Alert.alert("Error", "No active venue.");
        if (!fromNode || !toNode) return Alert.alert("Error", "Select both From and To rooms.");
        if (fromNode === toNode) return Alert.alert("Error", "Cannot connect a room to itself.");
        if (lockedHeading === null) return Alert.alert("Error", "Please lock in the compass heading.");

        const newEdge: Edge = {
            id: Date.now().toString(),
            venueId: data.activeVenueId,
            fromNodeLabel: fromNode,
            toNodeLabel: toNode,
            cost: parseInt(steps) || 5,
            heading: lockedHeading
        };

        const newData = { ...data, edges: [...data.edges, newEdge] };
        await saveData(newData);
        setData(newData);

        Alert.alert("Success!", `Path saved: ${fromNode} -> ${toNode} at ${lockedHeading}°`);
        setToNode(null);
        setLockedHeading(null);
    };

    const handlePublish = async () => {
        if (!data?.activeVenueId) return;
        setIsPublishing(true);
        try {
            await publishVenueToCloud(data.activeVenueId);
            Alert.alert("Success", "Your map is now live on the Cloud!");
            loadCloudMaps();
        } catch (e: any) {
            Alert.alert("Publish Error", e.message);
        }
        setIsPublishing(false);
    };

    const handleDownload = async (cloudId: string, mapName: string) => {
        setIsDownloading(true);
        try {
            await downloadVenueFromCloud(cloudId);
            const newData = await loadData();
            setData(newData);
            Alert.alert("Downloaded!", `${mapName} has been downloaded and set as your active map.`);
        } catch (e: any) {
            Alert.alert("Download Error", e.message);
        }
        setIsDownloading(false);
    };

    if (!data) return <View style={styles.container}><Text style={styles.title}>Loading...</Text></View>;

    return (
        <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }} accessible={true}>
            <Text style={styles.title} accessibilityRole="header">Map Builder</Text>

            {/* NEW: CLOUD DASHBOARD */}
            <View style={styles.cloudCard}>
                <Text style={styles.sectionHeader}>Cloud Community</Text>
                <TouchableOpacity style={styles.publishBtn} onPress={handlePublish} disabled={isPublishing}>
                    <Text style={styles.publishBtnText}>
                        {isPublishing ? "Publishing..." : "⬆️ Publish Current Map to Cloud"}
                    </Text>
                </TouchableOpacity>

                <Text style={styles.subText}>Download Public Maps:</Text>
                {isDownloading && <ActivityIndicator color="#007AFF" />}
                {cloudMaps.map(map => (
                    <View key={map.id} style={styles.cloudMapRow}>
                        <Text style={styles.cloudMapName}>{map.name}</Text>
                        <TouchableOpacity style={styles.downloadBtn} onPress={() => handleDownload(map.id, map.name)}>
                            <Text style={styles.downloadBtnText}>⬇️ Download</Text>
                        </TouchableOpacity>
                    </View>
                ))}
            </View>

            <View style={styles.divider} />

            <Text style={styles.subtitle}>Connect your surveyed rooms.</Text>

            <Text style={styles.sectionHeader}>1. Standing In:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scrollRow}>
                {availableNodes.map(node => (
                    <TouchableOpacity key={`from-${node}`} style={[styles.pill, fromNode === node && styles.pillActive]} onPress={() => setFromNode(node)}>
                        <Text style={styles.pillText}>{node}</Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            <Text style={styles.sectionHeader}>2. Facing Towards:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scrollRow}>
                {availableNodes.map(node => (
                    <TouchableOpacity key={`to-${node}`} style={[styles.pill, toNode === node && styles.pillActive]} onPress={() => setToNode(node)}>
                        <Text style={styles.pillText}>{node}</Text>
                    </TouchableOpacity>
                ))}
            </ScrollView>

            <Text style={styles.sectionHeader}>3. Distance (Steps):</Text>
            <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={steps}
                onChangeText={setSteps}
                placeholder="e.g. 5"
                placeholderTextColor="#888"
            />

            <Text style={styles.sectionHeader}>4. Point Phone & Lock Heading:</Text>
            <View style={styles.compassCard}>
                <Text style={styles.compassLive}>Live: {heading}°</Text>
                <TouchableOpacity style={styles.lockButton} onPress={() => setLockedHeading(heading)}>
                    <Text style={styles.lockButtonText}>{lockedHeading !== null ? `Locked at ${lockedHeading}°` : 'Lock Current Heading'}</Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.saveButton} onPress={handleSaveEdge}>
                <Text style={styles.saveButtonText}>Save Path to Memory</Text>
            </TouchableOpacity>

            <Text style={styles.sectionHeader}>Saved Paths ({data.edges.filter(e => e.venueId === data.activeVenueId).length}):</Text>
            {data.edges.filter(e => e.venueId === data.activeVenueId).map(e => (
                <View key={e.id} style={styles.savedEdgeRow}>
                    <Text style={styles.savedEdgeText}>{e.fromNodeLabel} → {e.toNodeLabel} ({e.cost} steps @ {e.heading}°)</Text>
                </View>
            ))}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#121212', padding: 20 },
    title: { fontSize: 28, fontWeight: 'bold', color: '#fff', marginTop: 40, alignSelf: 'center', marginBottom: 10 },
    subtitle: { color: '#aaa', alignSelf: 'center', marginBottom: 20 },
    sectionHeader: { color: '#007AFF', fontSize: 18, fontWeight: 'bold', marginTop: 15, marginBottom: 10 },

    // Cloud Styles
    cloudCard: { backgroundColor: '#1e1e1e', padding: 15, borderRadius: 12, marginBottom: 10, borderColor: '#333', borderWidth: 1 },
    publishBtn: { backgroundColor: '#5E5CE6', padding: 15, borderRadius: 10, alignItems: 'center', marginBottom: 15 },
    publishBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
    subText: { color: '#aaa', fontSize: 14, marginBottom: 10 },
    cloudMapRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#2a2a2a', padding: 12, borderRadius: 8, marginBottom: 8 },
    cloudMapName: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
    downloadBtn: { backgroundColor: '#34C759', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
    downloadBtnText: { color: '#fff', fontWeight: 'bold' },
    divider: { height: 1, backgroundColor: '#333', marginVertical: 20 },

    scrollRow: { flexDirection: 'row', marginBottom: 10 },
    pill: { backgroundColor: '#333', paddingVertical: 10, paddingHorizontal: 15, borderRadius: 20, marginRight: 10, height: 40 },
    pillActive: { backgroundColor: '#34C759' },
    pillText: { color: '#fff', fontWeight: 'bold' },

    input: { backgroundColor: '#1e1e1e', color: '#fff', fontSize: 18, padding: 15, borderRadius: 10, borderWidth: 1, borderColor: '#333' },

    compassCard: { backgroundColor: '#1e1e1e', padding: 20, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#333' },
    compassLive: { color: '#4CAF50', fontSize: 24, fontWeight: 'bold', marginBottom: 15 },
    lockButton: { backgroundColor: '#ff9500', paddingVertical: 12, paddingHorizontal: 30, borderRadius: 10 },
    lockButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },

    saveButton: { backgroundColor: '#007AFF', padding: 18, borderRadius: 10, alignItems: 'center', marginTop: 40, marginBottom: 30 },
    saveButtonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },

    savedEdgeRow: { backgroundColor: '#1e1e1e', padding: 12, borderRadius: 8, marginBottom: 8 },
    savedEdgeText: { color: '#bbb', fontSize: 14 }
});