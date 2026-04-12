import {
    CloudMap,
    downloadVenueFromCloud,
    fetchCloudVenues,
    loadData,
    publishVenueToCloud,
    saveData, // <--- ADDED: We need this to save the cleaned data locally
    StorageData,
} from '@/src/storage';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert, PanResponder,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

type Tab = 'publish' | 'browse';

export default function BuilderScreen() {
    const router = useRouter();
    const [data, setData] = useState<StorageData | null>(null);
    const [activeTab, setActiveTab] = useState<Tab>('browse');

    const [pubAuthor, setPubAuthor] = useState('');
    const [publishingId, setPublishingId] = useState<string | null>(null);

    const [cloudMaps, setCloudMaps] = useState<CloudMap[]>([]);
    const [isLoadingCloud, setIsLoadingCloud] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);

    const speak = (text: string) => {
        Speech.stop();
        Speech.speak(text, { rate: 1.1 });
    };

    useFocusEffect(
        useCallback(() => {
            loadData().then(setData);
            loadCloud();
            setTimeout(() => {
                speak('Cloud Hub. Browse community venues or publish your own maps.');
            }, 500);
            return () => Speech.stop();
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
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    router.navigate('/');
                }
            }
        })
    ).current;

    const loadCloud = async () => {
        setIsLoadingCloud(true);
        try {
            const maps = await fetchCloudVenues();
            setCloudMaps(maps);
        } catch (e) {
            console.log('Cloud load failed:', e);
        }
        setIsLoadingCloud(false);
    };

    const handleDownload = async (map: CloudMap) => {
        setDownloadingId(map.id);
        speak(`Downloading ${map.name}`);
        try {
            await downloadVenueFromCloud(map.id);
            const newData = await loadData();
            setData(newData);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            speak(`${map.name} synced successfully. Check your Survey tab.`);
            Alert.alert('Synced!', `${map.name} has been downloaded to your Venues list.`);
        } catch (e: any) {
            Alert.alert('Error', e.message);
        }
        setDownloadingId(null);
    };

    const handlePublish = async (venueId: string, venueName: string) => {
        setPublishingId(venueId);
        speak(`Syncing ${venueName} to the cloud.`);

        try {
            // =========================================================================
            // DATA SANITIZER PATCH: 
            // Fixes the "Cannot read property 'trim' of undefined" error by cleaning 
            // the local data before the publish script touches it!
            // =========================================================================
            if (data) {
                const cleanedFingerprints = data.fingerprints.map(fp => ({
                    ...fp,
                    folder: fp.folder ? String(fp.folder).trim() : "",
                    subFolder: fp.subFolder ? String(fp.subFolder).trim() : "",
                    label: fp.label ? String(fp.label).trim() : ""
                }));

                const cleanedEdges = data.edges.map(e => ({
                    ...e,
                    fromNodeLabel: e.fromNodeLabel ? String(e.fromNodeLabel).trim() : "",
                    toNodeLabel: e.toNodeLabel ? String(e.toNodeLabel).trim() : ""
                }));

                const cleanedData = {
                    ...data,
                    fingerprints: cleanedFingerprints,
                    edges: cleanedEdges
                };

                await saveData(cleanedData);
                setData(cleanedData); // Keep local state in sync
            }
            // =========================================================================

            // Safely pass the author name to avoid undefined errors there too
            const safeAuthor = pubAuthor && pubAuthor.trim() !== "" ? pubAuthor.trim() : "Community";

            await publishVenueToCloud(venueId, safeAuthor);

            const newData = await loadData(); // Refresh local state after Git Merge
            setData(newData);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            speak(`Sync complete.`);
            Alert.alert('Published!', `${venueName} has been merged with the community cloud.`);
            loadCloud();
            setActiveTab('browse');

        } catch (e: any) {
            Alert.alert('Publish Error', e.message);
            speak('Publish failed.');
        }

        setPublishingId(null);
    };

    if (!data) return <View style={styles.container}><ActivityIndicator color="#00FF88" style={{ marginTop: 80 }} /></View>;

    // Filter out the 'default' placeholder
    const localVenues = data.venues.filter(v => v.id !== 'default');

    return (
        <View style={styles.container} {...panResponder.panHandlers}>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
                <Text style={styles.title}>CLOUD HUB</Text>

                <View style={styles.tabRow}>
                    <TouchableOpacity style={[styles.tab, activeTab === 'browse' && styles.tabActive]} onPress={() => { setActiveTab('browse'); loadCloud(); }}>
                        <Text style={[styles.tabText, activeTab === 'browse' && styles.tabTextActive]}>BROWSE VENUES</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.tab, activeTab === 'publish' && styles.tabActive]} onPress={() => setActiveTab('publish')}>
                        <Text style={[styles.tabText, activeTab === 'publish' && styles.tabTextActive]}>PUBLISH & SYNC</Text>
                    </TouchableOpacity>
                </View>

                {/* ========================================== */}
                {/* BROWSE TAB: DOWNLOAD COMMUNITY MAPS        */}
                {/* ========================================== */}
                {activeTab === 'browse' && (
                    <View>
                        <View style={styles.browseHeader}>
                            <Text style={styles.sectionTitle}>GLOBAL VENUES</Text>
                            <TouchableOpacity onPress={loadCloud} style={styles.refreshBtn}>
                                <Text style={styles.refreshBtnText}>↻ REFRESH</Text>
                            </TouchableOpacity>
                        </View>

                        {isLoadingCloud ? (
                            <ActivityIndicator color="#00FF88" style={{ marginTop: 40 }} />
                        ) : cloudMaps.length === 0 ? (
                            <View style={styles.emptyState}><Text style={styles.emptyText}>No venues published yet.</Text></View>
                        ) : (
                            cloudMaps.map(map => (
                                <View key={map.id} style={styles.listCard}>
                                    <View style={styles.cardInfo}>
                                        <Text style={styles.cardTitle}>{map.name}</Text>
                                        <Text style={styles.cardSubtitle}>Last updated by: {map.created_by || 'Community'}</Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.actionBtnGreen}
                                        onPress={() => handleDownload(map)}
                                        disabled={downloadingId === map.id}
                                    >
                                        {downloadingId === map.id ? (
                                            <ActivityIndicator color="#000" size="small" />
                                        ) : (
                                            <Text style={styles.actionBtnTextBlack}>⬇ GET</Text>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            ))
                        )}
                    </View>
                )}

                {/* ========================================== */}
                {/* PUBLISH TAB: UPLOAD LOCAL MAPS             */}
                {/* ========================================== */}
                {activeTab === 'publish' && (
                    <View>
                        <Text style={styles.sectionTitle}>YOUR DETAILS</Text>
                        <Text style={styles.fieldLabel}>AUTHOR / TEAM NAME</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="e.g. Bennett Team O2 (Optional)"
                            placeholderTextColor="#555"
                            value={pubAuthor}
                            onChangeText={setPubAuthor}
                        />

                        <View style={styles.divider} />

                        <Text style={styles.sectionTitle}>LOCAL VENUES READY TO SYNC</Text>
                        <Text style={styles.sectionSubtitle}>
                            Publishing will merge your scanned rooms and paths into the global cloud map. No data is overwritten.
                        </Text>

                        {localVenues.length === 0 ? (
                            <Text style={styles.emptyText}>You haven't created any venues in the Survey screen yet.</Text>
                        ) : (
                            localVenues.map(venue => {
                                // Count actual rooms, excluding the structural directory ghosts
                                const venueRooms = data.fingerprints.filter(fp => fp.venueId === venue.id && fp.label !== '__DIR__');
                                return (
                                    <View key={venue.id} style={styles.listCard}>
                                        <View style={styles.cardInfo}>
                                            <Text style={styles.cardTitle}>{venue.name}</Text>
                                            <Text style={styles.cardSubtitle}>{venueRooms.length} locations scanned</Text>
                                        </View>
                                        <TouchableOpacity
                                            style={[styles.actionBtnOutline, publishingId === venue.id && styles.actionBtnDisabled]}
                                            onPress={() => handlePublish(venue.id, venue.name)}
                                            disabled={publishingId !== null}
                                        >
                                            {publishingId === venue.id ? (
                                                <ActivityIndicator color="#00FF88" size="small" />
                                            ) : (
                                                <Text style={styles.actionBtnTextGreen}>⬆ SYNC</Text>
                                            )}
                                        </TouchableOpacity>
                                    </View>
                                );
                            })
                        )}
                    </View>
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000000' },
    scroll: { flex: 1 },
    content: { padding: 20, paddingBottom: 60 },
    title: { color: '#00FF88', fontSize: 32, fontWeight: '900', letterSpacing: 6, marginTop: 40, marginBottom: 24, textAlign: 'center' },

    tabRow: { flexDirection: 'row', backgroundColor: '#0a0a0a', borderRadius: 12, borderWidth: 1, borderColor: '#1a1a1a', marginBottom: 24, overflow: 'hidden' },
    tab: { flex: 1, paddingVertical: 16, alignItems: 'center' },
    tabActive: { backgroundColor: '#00FF88' },
    tabText: { color: '#555', fontSize: 13, fontWeight: '700', letterSpacing: 3 },
    tabTextActive: { color: '#000000' },

    browseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    sectionTitle: { color: '#00AA66', fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 10 },
    sectionSubtitle: { color: '#555', fontSize: 13, marginBottom: 20, lineHeight: 20 },

    refreshBtn: { backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1a1a1a', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8 },
    refreshBtnText: { color: '#00FF88', fontSize: 12, fontWeight: '700', letterSpacing: 1 },

    emptyState: { alignItems: 'center', paddingVertical: 40 },
    emptyText: { color: '#555', fontSize: 14, fontWeight: '600', fontStyle: 'italic' },

    // Card Layout
    listCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1a1a1a', borderRadius: 12, padding: 16, marginBottom: 12 },
    cardInfo: { flex: 1 },
    cardTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginBottom: 4 },
    cardSubtitle: { color: '#666', fontSize: 12 },

    actionBtnGreen: { backgroundColor: '#00FF88', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, minWidth: 80, alignItems: 'center' },
    actionBtnTextBlack: { color: '#000000', fontWeight: '900', fontSize: 12, letterSpacing: 1 },

    actionBtnOutline: { backgroundColor: '#001a0d', borderWidth: 1, borderColor: '#00FF88', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, minWidth: 80, alignItems: 'center' },
    actionBtnDisabled: { borderColor: '#333', backgroundColor: '#111' },
    actionBtnTextGreen: { color: '#00FF88', fontWeight: '900', fontSize: 12, letterSpacing: 1 },

    fieldLabel: { color: '#555', fontSize: 11, letterSpacing: 3, fontWeight: '700', marginTop: 20, marginBottom: 8 },
    input: { backgroundColor: '#0a0a0a', color: '#FFFFFF', borderWidth: 1, borderColor: '#1a1a1a', padding: 18, borderRadius: 12, fontSize: 16, fontWeight: '500' },

    divider: { height: 1, backgroundColor: '#111', marginVertical: 32 },
});