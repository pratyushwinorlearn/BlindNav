import { Edge, Fingerprint, loadData, saveData, StorageData, Venue } from '@/src/storage';
import { useSensorFusion } from '@/src/useSensorFusion';
import { scanWifi } from '@/src/WifiScanner';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image, PanResponder, Pressable,
    ScrollView, StyleSheet, Text, TextInput,
    TouchableOpacity, View
} from 'react-native';

type ViewMode = 'venues' | 'tree' | 'scanning';

export default function SurveyScreen() {
    const router = useRouter();
    const [data, setData] = useState<StorageData | null>(null);

    // UI Flow States
    const [viewMode, setViewMode] = useState<ViewMode>('venues');
    const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});

    // Venue Creation States
    const [isAddingVenue, setIsAddingVenue] = useState(false);
    const [newVenueName, setNewVenueName] = useState('');

    // Folder Creation States
    const [isAddingFolder, setIsAddingFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [addingSubFolderTo, setAddingSubFolderTo] = useState<string | null>(null);
    const [newSubFolderName, setNewSubFolderName] = useState('');

    // Scanning States
    const [activeFolder, setActiveFolder] = useState<string>('');
    const [activeSubFolder, setActiveSubFolder] = useState<string>('');
    const [label, setLabel] = useState('');
    const [x, setX] = useState<number | null>(null);
    const [y, setY] = useState<number | null>(null);
    const [isScanning, setIsScanning] = useState(false);
    const [scanProgress, setScanProgress] = useState<string | null>(null);

    const { heading, walkingHeading, direction, steps } = useSensorFusion();

    // Breadcrumb Engine States
    const [previousNode, setPreviousNode] = useState<string | null>(null);
    const [previousSteps, setPreviousSteps] = useState<number>(0);

    const speak = (text: string) => {
        Speech.stop();
        Speech.speak(text, { rate: 1.1, language: 'en' });
    };

    useFocusEffect(
        useCallback(() => {
            loadData().then((loadedData) => {
                setData(loadedData);
                if (loadedData.venues.length <= 1) {
                    setViewMode('venues');
                } else if (viewMode === 'venues' && loadedData.activeVenueId !== 'default') {
                    setViewMode('tree');
                }
            });
            return () => { Speech.stop(); };
        }, [])
    );

    const panResponder = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (evt, gestureState) => {
                return Math.abs(gestureState.dx) > 30 || Math.abs(gestureState.dy) > 30;
            },
            onPanResponderRelease: (evt, gestureState) => {
                const { dy } = gestureState;
                if (dy > 50) {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    if (viewMode === 'scanning') {
                        setViewMode('tree');
                        speak("Returned to building tree.");
                    } else if (viewMode === 'tree') {
                        setViewMode('venues');
                        speak("Returned to venue selection.");
                    } else {
                        router.navigate('/');
                    }
                }
            }
        })
    ).current;

    useEffect(() => {
        Location.requestForegroundPermissionsAsync();
    }, []);

    useEffect(() => {
        if (previousNode) {
            setPreviousNode(null);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            speak("Folder changed. Breadcrumb trail reset.");
        }
    }, [activeFolder, activeSubFolder]);

    // ==========================================
    // DELETION HANDLERS
    // ==========================================
    const handleDeleteVenue = (venueId: string, venueName: string) => {
        Alert.alert("Delete Venue", `Delete ${venueName} and ALL its buildings, rooms, and paths?`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete", style: "destructive", onPress: async () => {
                    if (!data) return;
                    const newData = {
                        ...data,
                        venues: data.venues.filter(v => v.id !== venueId),
                        fingerprints: data.fingerprints.filter(fp => fp.venueId !== venueId),
                        edges: data.edges.filter(e => e.venueId !== venueId),
                        activeVenueId: data.activeVenueId === venueId ? 'default' : data.activeVenueId
                    };
                    await saveData(newData);
                    setData(newData);
                    if (newData.activeVenueId === 'default') setViewMode('venues');
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
            }
        ]);
    };

    const handleDeleteFolder = (folderName: string) => {
        Alert.alert("Delete Building/Road", `Delete ${folderName} and all floors inside it?`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete", style: "destructive", onPress: async () => {
                    if (!data) return;
                    const safeFolder = folderName.trim();
                    const newData = {
                        ...data,
                        fingerprints: data.fingerprints.filter(fp => !(fp.venueId === data.activeVenueId && fp.folder?.trim() === safeFolder)),
                    };
                    await saveData(newData);
                    setData(newData);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
            }
        ]);
    };

    const handleDeleteSubFolder = (folderName: string, subFolderName: string) => {
        Alert.alert("Delete Floor/Corridor", `Delete ${subFolderName} and all scanned rooms inside it?`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete", style: "destructive", onPress: async () => {
                    if (!data) return;
                    const safeFolder = folderName.trim();
                    const safeSub = subFolderName.trim();
                    const newData = {
                        ...data,
                        fingerprints: data.fingerprints.filter(fp =>
                            !(fp.venueId === data.activeVenueId && fp.folder?.trim() === safeFolder && fp.subFolder?.trim() === safeSub)
                        ),
                    };
                    await saveData(newData);
                    setData(newData);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
            }
        ]);
    };

    // NEW: Path Deletion Handler
    const handleDeleteEdge = (edgeId: string) => {
        Alert.alert("Delete Path", "Remove this navigational path?", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete", style: "destructive", onPress: async () => {
                    if (!data) return;
                    const newData = {
                        ...data,
                        edges: data.edges.filter(e => e.id !== edgeId),
                    };
                    await saveData(newData);
                    setData(newData);
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }
            }
        ]);
    };

    const handleCreateVenue = async () => {
        if (!newVenueName.trim() || !data) return;
        const newVenue: Venue = { id: Date.now().toString(), name: newVenueName.trim() };
        const newData = {
            ...data,
            venues: [...data.venues, newVenue],
            activeVenueId: newVenue.id
        };
        await saveData(newData);
        setData(newData);
        setIsAddingVenue(false);
        setNewVenueName('');
        setViewMode('tree');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        speak(`Created venue ${newVenue.name}. Now add buildings or roads.`);
    };

    const handleSelectVenue = async (venueId: string, venueName: string) => {
        if (!data) return;
        const newData = { ...data, activeVenueId: venueId };
        await saveData(newData);
        setData(newData);
        setViewMode('tree');
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        speak(`Selected ${venueName}.`);
    };

    const saveDirectoryMarker = async (folderName: string, subFolderName: string = '') => {
        if (!data?.activeVenueId) return;
        const dirMarker: Fingerprint = {
            id: `dir_${Date.now()}`,
            venueId: data.activeVenueId,
            label: '__DIR__',
            folder: folderName.trim(),
            subFolder: subFolderName.trim(),
            x: 0, y: 0, signals: {}, timestamp: Date.now()
        };
        const newData = { ...data, fingerprints: [...data.fingerprints, dirMarker] };
        await saveData(newData);
        setData(newData);
    };

    const handleCreateFolder = async () => {
        if (!newFolderName.trim()) return;
        await saveDirectoryMarker(newFolderName.trim());
        setExpandedFolders(prev => ({ ...prev, [newFolderName.trim()]: true }));
        setIsAddingFolder(false);
        setNewFolderName('');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    };

    const handleCreateSubFolder = async (folder: string) => {
        if (!newSubFolderName.trim()) return;
        await saveDirectoryMarker(folder, newSubFolderName.trim());
        setAddingSubFolderTo(null);
        setNewSubFolderName('');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    };

    const handleSelectSubfolder = (folder: string, subfolder: string) => {
        setActiveFolder(folder);
        setActiveSubFolder(subfolder);
        setViewMode('scanning');
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        speak(`Opened ${subfolder}. Select an existing room to branch off, or start a new trail.`);
    };

    const handleMapPress = (evt: any) => {
        const locX = evt.nativeEvent.locationX;
        const locY = evt.nativeEvent.locationY;
        setX((locX / 300) * 100);
        setY((locY / 300) * 100);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    };

    const handleScanAndSave = async () => {
        if (!activeFolder || !activeSubFolder) return;
        if (!label) { speak('Please enter a room label.'); return; }
        if (x === null || y === null) { speak('Please tap the map.'); return; }
        if (!data?.activeVenueId) return;

        setIsScanning(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        speak('Scanning room.');

        let totalAPs = 0;
        const NUM_SCANS = 8;
        const fingerprintsToSave: Fingerprint[] = [];

        for (let i = 1; i <= NUM_SCANS; i++) {
            setScanProgress(`Scan ${i} of ${NUM_SCANS}...`);
            try {
                const networks = await scanWifi();
                if (networks?.length > 0) {
                    const signals: Record<string, number> = {};
                    networks.forEach((n: any) => { signals[n.BSSID] = n.level; });
                    totalAPs += networks.length;
                    fingerprintsToSave.push({
                        id: `${Date.now()}-${i}`,
                        venueId: data.activeVenueId,
                        label: label.trim(),
                        folder: activeFolder.trim(),
                        subFolder: activeSubFolder.trim(),
                        x, y, signals, timestamp: Date.now(),
                    });
                    setScanProgress(`Scan ${i} of ${NUM_SCANS} — ${networks.length} APs`);
                }
            } catch (e) { console.error(e); }
            if (i < NUM_SCANS) await new Promise(r => setTimeout(r, 2000));
        }

        setIsScanning(false);

        if (fingerprintsToSave.length === 0) {
            speak('No WiFi networks found.');
            setScanProgress(null);
            return;
        }

        const newData = { ...data, fingerprints: [...data.fingerprints, ...fingerprintsToSave] };
        let edgeMessage = '';

        if (previousNode && previousNode !== label.trim()) {
            const currentSteps = Number(steps) || 0;
            const stepDiff = Math.max(1, currentSteps - previousSteps);
            const corridorHeading = Math.round(walkingHeading);
            const reverseHeading = (corridorHeading + 180) % 360;

            const newEdgeForward: Edge = {
                id: `fw_${Date.now()}`,
                venueId: data.activeVenueId,
                fromNodeLabel: previousNode,
                toNodeLabel: label.trim(),
                cost: stepDiff,
                heading: corridorHeading
            };

            const newEdgeReverse: Edge = {
                id: `rv_${Date.now()}`,
                venueId: data.activeVenueId,
                fromNodeLabel: label.trim(),
                toNodeLabel: previousNode,
                cost: stepDiff,
                heading: reverseHeading
            };

            newData.edges = [...newData.edges, newEdgeForward, newEdgeReverse];
            edgeMessage = ` Bi-directional path linked to ${previousNode}.`;
        }

        await saveData(newData);
        setData(newData);

        setPreviousNode(label.trim());
        setPreviousSteps(Number(steps) || 0);

        speak(`Saved.${edgeMessage}`);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setScanProgress(null);
        setLabel('');
        setX(null);
        setY(null);
    };

    if (!data) return <ActivityIndicator style={{ marginTop: 50 }} color="#00FF88" />;

    const folderTree: Record<string, Set<string>> = {};
    const activeVenueFingerprints = data.fingerprints.filter(fp => fp.venueId === data.activeVenueId);

    // NEW: Pull all edges for the active venue
    const activeVenueEdges = data.edges.filter(e => e.venueId === data.activeVenueId);

    activeVenueFingerprints.forEach(fp => {
        if (fp.folder) {
            if (!folderTree[fp.folder]) folderTree[fp.folder] = new Set();
            if (fp.subFolder) folderTree[fp.folder].add(fp.subFolder);
        }
    });

    const activeVenue = data.venues.find(v => v.id === data.activeVenueId);

    const roomsInCurrentFloor = Array.from(new Set(
        activeVenueFingerprints
            .filter(fp => fp.folder === activeFolder && fp.subFolder === activeSubFolder && fp.label !== '__DIR__')
            .map(fp => fp.label)
    ));

    return (
        <View style={styles.container} {...panResponder.panHandlers}>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>

                {viewMode === 'venues' && (
                    <View style={styles.treeContainer}>
                        <Text style={styles.title}>VENUES</Text>
                        <Text style={styles.sectionHeader}>SELECT OR CREATE A UNIVERSITY</Text>

                        {data.venues.filter(v => v.id !== 'default').map(venue => (
                            <View key={venue.id} style={[styles.folderRow, { marginBottom: 10, borderRadius: 12, paddingRight: 5 }]}>
                                <TouchableOpacity
                                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                                    onPress={() => handleSelectVenue(venue.id, venue.name)}
                                >
                                    <Text style={styles.folderIcon}>{data.activeVenueId === venue.id ? '★' : '▶'}</Text>
                                    <Text style={styles.folderName}>{venue.name}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteVenue(venue.id, venue.name)}>
                                    <Text style={styles.deleteBtnText}>🗑</Text>
                                </TouchableOpacity>
                            </View>
                        ))}

                        {isAddingVenue ? (
                            <View style={styles.addInputRow}>
                                <TextInput
                                    style={styles.addInput}
                                    placeholder="e.g. Bennett University"
                                    placeholderTextColor="#555"
                                    value={newVenueName}
                                    onChangeText={setNewVenueName}
                                    autoFocus
                                />
                                <TouchableOpacity style={styles.addSaveBtn} onPress={handleCreateVenue}>
                                    <Text style={styles.addSaveBtnText}>SAVE</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <TouchableOpacity style={styles.addMainBtn} onPress={() => setIsAddingVenue(true)}>
                                <Text style={styles.addMainBtnText}>+ CREATE NEW VENUE</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                {viewMode === 'tree' && (
                    <View style={styles.treeContainer}>
                        <Text style={styles.title}>STRUCTURE</Text>
                        <Text style={styles.sectionHeader}>BUILDING BLOCKS & ROADS FOR: {activeVenue?.name}</Text>

                        <TouchableOpacity style={styles.backBtnSmall} onPress={() => setViewMode('venues')}>
                            <Text style={styles.backBtnTextSmall}>← Switch Venue</Text>
                        </TouchableOpacity>

                        {Object.keys(folderTree).length === 0 && !isAddingFolder && (
                            <Text style={styles.emptyText}>No buildings added yet. Create one below.</Text>
                        )}

                        {Object.keys(folderTree).map(folder => (
                            <View key={folder} style={styles.folderWrapper}>
                                <View style={styles.folderRow}>
                                    <TouchableOpacity
                                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                                        onPress={() => {
                                            setExpandedFolders(prev => ({ ...prev, [folder]: !prev[folder] }));
                                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                        }}
                                    >
                                        <Text style={styles.folderIcon}>{expandedFolders[folder] ? '▼' : '▶'}</Text>
                                        <Text style={styles.folderName}>{folder}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDeleteFolder(folder)}>
                                        <Text style={styles.deleteBtnText}>🗑</Text>
                                    </TouchableOpacity>
                                </View>

                                {expandedFolders[folder] && (
                                    <View style={styles.subfolderContainer}>
                                        {Array.from(folderTree[folder]).filter(sub => sub !== '').map(sub => (
                                            <View key={sub} style={styles.subfolderRow}>
                                                <TouchableOpacity
                                                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                                                    onPress={() => handleSelectSubfolder(folder, sub)}
                                                >
                                                    <Text style={styles.subfolderIcon}>└─</Text>
                                                    <Text style={styles.subfolderName}>{sub}</Text>
                                                    <Text style={styles.scanArrow}>Scan →</Text>
                                                </TouchableOpacity>
                                                <TouchableOpacity style={styles.deleteBtnSmall} onPress={() => handleDeleteSubFolder(folder, sub)}>
                                                    <Text style={styles.deleteBtnTextSmall}>🗑</Text>
                                                </TouchableOpacity>
                                            </View>
                                        ))}

                                        {addingSubFolderTo === folder ? (
                                            <View style={styles.addInputRow}>
                                                <TextInput
                                                    style={styles.addInput}
                                                    placeholder="e.g. Floor 6, North Wing"
                                                    placeholderTextColor="#555"
                                                    value={newSubFolderName}
                                                    onChangeText={setNewSubFolderName}
                                                    autoFocus
                                                />
                                                <TouchableOpacity style={styles.addSaveBtn} onPress={() => handleCreateSubFolder(folder)}>
                                                    <Text style={styles.addSaveBtnText}>ADD</Text>
                                                </TouchableOpacity>
                                            </View>
                                        ) : (
                                            <TouchableOpacity style={styles.addBtn} onPress={() => setAddingSubFolderTo(folder)}>
                                                <Text style={styles.addBtnText}>+ Add Floor / Corridor</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                )}
                            </View>
                        ))}

                        {isAddingFolder ? (
                            <View style={styles.addInputRow}>
                                <TextInput
                                    style={styles.addInput}
                                    placeholder="e.g. P Block, Main Road"
                                    placeholderTextColor="#555"
                                    value={newFolderName}
                                    onChangeText={setNewFolderName}
                                    autoFocus
                                />
                                <TouchableOpacity style={styles.addSaveBtn} onPress={handleCreateFolder}>
                                    <Text style={styles.addSaveBtnText}>SAVE</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <TouchableOpacity style={styles.addMainBtn} onPress={() => setIsAddingFolder(true)}>
                                <Text style={styles.addMainBtnText}>+ ADD NEW BUILDING OR ROAD</Text>
                            </TouchableOpacity>
                        )}

                        {/* ========================================== */}
                        {/* NEW: VISUALIZE AND MANAGE EDGES            */}
                        {/* ========================================== */}
                        <View style={styles.edgesSection}>
                            <Text style={styles.sectionHeader}>ESTABLISHED PATHS</Text>
                            {activeVenueEdges.length === 0 ? (
                                <Text style={styles.emptyText}>No paths recorded yet. Use the Breadcrumb Trail while scanning rooms to link them together.</Text>
                            ) : (
                                activeVenueEdges.map(edge => (
                                    <View key={edge.id} style={styles.edgeRow}>
                                        <View style={styles.edgeInfo}>
                                            <Text style={styles.edgeNodes}>
                                                <Text style={styles.edgeNodeText}>{edge.fromNodeLabel}</Text>
                                                <Text style={styles.edgeArrow}> → </Text>
                                                <Text style={styles.edgeNodeText}>{edge.toNodeLabel}</Text>
                                            </Text>
                                            <Text style={styles.edgeMeta}>
                                                Heading: {edge.heading}°  |  Distance: {edge.cost} steps
                                            </Text>
                                        </View>
                                        <TouchableOpacity style={styles.deleteBtnSmall} onPress={() => handleDeleteEdge(edge.id)}>
                                            <Text style={styles.deleteBtnTextSmall}>🗑</Text>
                                        </TouchableOpacity>
                                    </View>
                                ))
                            )}
                        </View>
                    </View>
                )}

                {viewMode === 'scanning' && (
                    <View style={styles.scanningContainer}>
                        <Text style={styles.title}>SURVEY</Text>
                        <View style={styles.scanningHeader}>
                            <TouchableOpacity
                                style={styles.backBtn}
                                onPress={() => {
                                    setViewMode('tree');
                                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                }}
                            >
                                <Text style={styles.backBtnText}>← BACK TO FOLDERS</Text>
                            </TouchableOpacity>
                            <View style={styles.activeContextBox}>
                                <Text style={styles.activeContextLabel}>MAPPING FLOOR:</Text>
                                <Text style={styles.activeContextText}>{activeFolder} › {activeSubFolder}</Text>
                            </View>
                        </View>

                        <View style={styles.trailCard}>
                            <Text style={styles.trailLabel}>BREADCRUMB TRAIL</Text>
                            {previousNode ? (
                                <View style={styles.trailActive}>
                                    <Text style={styles.trailText}>Tracking from: <Text style={{ color: '#00FF88' }}>{previousNode}</Text></Text>
                                    <TouchableOpacity style={styles.breakBtn} onPress={() => setPreviousNode(null)}>
                                        <Text style={styles.breakBtnText}>✕ BREAK</Text>
                                    </TouchableOpacity>
                                </View>
                            ) : (
                                <View>
                                    <Text style={styles.trailText}>No active trail. Select a starting point:</Text>
                                    {roomsInCurrentFloor.length > 0 ? (
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                                            {roomsInCurrentFloor.map(room => (
                                                <TouchableOpacity
                                                    key={room}
                                                    style={styles.roomPill}
                                                    onPress={() => {
                                                        setPreviousNode(room);
                                                        setPreviousSteps(Number(steps) || 0);
                                                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                                                        speak(`Path starting from ${room}. Walk to your next destination.`);
                                                    }}
                                                >
                                                    <Text style={styles.roomPillText}>{room}</Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>
                                    ) : (
                                        <Text style={[styles.trailText, { color: '#666', marginTop: 6, fontStyle: 'italic' }]}>
                                            Scan your first room to start a trail.
                                        </Text>
                                    )}
                                </View>
                            )}
                        </View>

                        <View style={styles.sensorCard}>
                            <Text style={styles.sensorTitle}>LIVE SENSORS</Text>
                            <View style={styles.sensorRow}>
                                <Text style={styles.sensorLabel}>Live Facing (Door)</Text>
                                <Text style={styles.sensorValue}>{direction} ({heading}°)</Text>
                            </View>
                            <View style={styles.sensorRow}>
                                <Text style={styles.sensorLabel}>Corridor Heading</Text>
                                <Text style={styles.sensorValue}>{walkingHeading}°</Text>
                            </View>
                            <View style={styles.sensorRow}>
                                <Text style={styles.sensorLabel}>Total Steps</Text>
                                <Text style={styles.sensorValue}>{steps}</Text>
                            </View>
                        </View>

                        <View style={styles.inputWrapper}>
                            <Text style={styles.inputLabel}>ROOM LABEL</Text>
                            <TextInput
                                style={styles.input}
                                placeholder="e.g. Room 617, Elevator"
                                placeholderTextColor="#333"
                                value={label}
                                onChangeText={setLabel}
                            />
                        </View>

                        <Text style={styles.mapHint}>TAP MAP TO MARK POSITION</Text>
                        <View style={styles.mapContainer}>
                            <Pressable onPress={handleMapPress} style={styles.mapPressable}>
                                <Image
                                    source={{ uri: 'https://via.placeholder.com/600x600.png?text=Floor+Plan' }}
                                    style={styles.mapImage}
                                    resizeMode="cover"
                                />
                                {x !== null && y !== null && (
                                    <View style={[styles.dot, {
                                        left: `${x}%` as any,
                                        top: `${y}%` as any,
                                        transform: [{ translateX: -10 }, { translateY: -10 }],
                                    }]} />
                                )}
                            </Pressable>
                        </View>

                        <TouchableOpacity
                            style={[styles.scanButton, isScanning && styles.scanButtonDisabled]}
                            onPress={handleScanAndSave}
                            disabled={isScanning}
                        >
                            <Text style={styles.scanButtonText}>
                                {isScanning ? `⏳  ${scanProgress ?? 'SCANNING...'}` : '📡  SCAN & SAVE ROOM'}
                            </Text>
                        </TouchableOpacity>
                    </View>
                )}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#000000' },
    scroll: { flex: 1 },
    content: { alignItems: 'center', padding: 20, paddingBottom: 60, width: '100%' },
    title: { color: '#00FF88', fontSize: 32, fontWeight: '900', letterSpacing: 6, marginTop: 40, marginBottom: 20, textAlign: 'center' },

    treeContainer: { width: '100%' },
    sectionHeader: { color: '#555', fontSize: 12, letterSpacing: 4, fontWeight: '700', marginBottom: 16, marginTop: 24, textAlign: 'center' },
    emptyText: { color: '#888', textAlign: 'center', marginBottom: 20, fontStyle: 'italic', paddingHorizontal: 20 },

    backBtnSmall: { alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#111', borderRadius: 8, marginBottom: 16, borderWidth: 1, borderColor: '#333' },
    backBtnTextSmall: { color: '#888', fontSize: 12, fontWeight: 'bold' },

    folderWrapper: { marginBottom: 12, backgroundColor: '#0a0a0a', borderRadius: 12, borderWidth: 1, borderColor: '#1a1a1a', overflow: 'hidden' },
    folderRow: { flexDirection: 'row', alignItems: 'center', padding: 18, backgroundColor: '#111' },
    folderIcon: { color: '#00FF88', fontSize: 14, marginRight: 12 },
    folderName: { color: '#FFF', fontSize: 18, fontWeight: '700', letterSpacing: 1 },

    subfolderContainer: { backgroundColor: '#050505', borderTopWidth: 1, borderTopColor: '#1a1a1a' },
    subfolderRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: '#111' },
    subfolderIcon: { color: '#555', marginRight: 10, fontSize: 14 },
    subfolderName: { color: '#CCC', fontSize: 16, fontWeight: '600', flex: 1 },
    scanArrow: { color: '#00FF88', fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },

    deleteBtn: { padding: 10, backgroundColor: '#220000', borderRadius: 8, marginLeft: 10 },
    deleteBtnText: { color: '#FF3B30', fontSize: 16 },
    deleteBtnSmall: { padding: 6, backgroundColor: '#220000', borderRadius: 6, marginLeft: 10 },
    deleteBtnTextSmall: { color: '#FF3B30', fontSize: 14 },

    addBtn: { padding: 16, paddingLeft: 44 },
    addBtnText: { color: '#00AA66', fontSize: 14, fontWeight: '700', letterSpacing: 1 },

    addMainBtn: { padding: 20, borderWidth: 1, borderColor: '#333', borderRadius: 12, alignItems: 'center', borderStyle: 'dashed', marginTop: 10 },
    addMainBtnText: { color: '#888', fontSize: 14, fontWeight: '700', letterSpacing: 2 },

    addInputRow: { flexDirection: 'row', padding: 12, paddingLeft: 24, alignItems: 'center' },
    addInput: { flex: 1, backgroundColor: '#111', color: '#FFF', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#333' },
    addSaveBtn: { backgroundColor: '#00FF88', padding: 14, borderRadius: 8, marginLeft: 10 },
    addSaveBtnText: { color: '#000', fontWeight: '900' },

    // Edge Styles
    edgesSection: { marginTop: 20, borderTopWidth: 1, borderTopColor: '#1a1a1a', paddingTop: 10 },
    edgeRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0a0a0a', padding: 16, borderRadius: 10, borderWidth: 1, borderColor: '#111', marginBottom: 10 },
    edgeInfo: { flex: 1 },
    edgeNodes: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    edgeNodeText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
    edgeArrow: { color: '#00FF88', fontSize: 14, fontWeight: 'bold' },
    edgeMeta: { color: '#888', fontSize: 12, marginTop: 2 },

    scanningContainer: { width: '100%' },
    scanningHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
    backBtn: { backgroundColor: '#111', borderWidth: 1, borderColor: '#333', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, marginRight: 12 },
    backBtnText: { color: '#FFF', fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },
    activeContextBox: { flex: 1, backgroundColor: '#001a0d', borderWidth: 1, borderColor: '#00FF88', borderRadius: 8, padding: 10 },
    activeContextLabel: { color: '#00AA66', fontSize: 9, letterSpacing: 2, fontWeight: 'bold', marginBottom: 2 },
    activeContextText: { color: '#FFF', fontSize: 14, fontWeight: '700' },

    trailCard: { width: '100%', backgroundColor: '#111', borderWidth: 1, borderColor: '#333', borderRadius: 12, padding: 16, marginBottom: 20 },
    trailLabel: { color: '#888', fontSize: 10, letterSpacing: 3, fontWeight: '700', marginBottom: 8 },
    trailText: { color: '#CCC', fontSize: 13, fontWeight: '600' },
    trailActive: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    breakBtn: { backgroundColor: '#FF3B30', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6 },
    breakBtnText: { color: '#FFF', fontSize: 10, fontWeight: 'bold' },

    roomPill: { backgroundColor: '#1a1a1a', borderWidth: 1, borderColor: '#333', paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20, marginRight: 10 },
    roomPillText: { color: '#00FF88', fontSize: 14, fontWeight: '700' },

    sensorCard: { width: '100%', backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#1a3a2a', borderRadius: 12, padding: 16, marginBottom: 20 },
    sensorTitle: { color: '#00FF88', fontSize: 11, letterSpacing: 4, fontWeight: '700', marginBottom: 12 },
    sensorRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
    sensorLabel: { color: '#555', fontSize: 15 },
    sensorValue: { color: '#00FF88', fontSize: 15, fontWeight: '700' },

    inputWrapper: { width: '100%', marginBottom: 16 },
    inputLabel: { color: '#555', fontSize: 11, letterSpacing: 3, marginBottom: 8, fontWeight: '700' },
    input: { backgroundColor: '#0a0a0a', color: '#FFFFFF', borderWidth: 1, borderColor: '#333', padding: 16, borderRadius: 12, fontSize: 16, fontWeight: '600' },

    mapHint: { color: '#555', fontSize: 11, letterSpacing: 3, marginBottom: 10, fontWeight: '700' },
    mapContainer: { width: 300, height: 300, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#1a3a2a', marginBottom: 20, alignSelf: 'center' },
    mapPressable: { width: '100%', height: '100%' },
    mapImage: { width: '100%', height: '100%', opacity: 0.4 },
    dot: { position: 'absolute', width: 20, height: 20, borderRadius: 10, backgroundColor: '#00FF88', borderWidth: 3, borderColor: '#000' },

    scanButton: { width: '100%', paddingVertical: 28, backgroundColor: '#00FF88', borderRadius: 14, alignItems: 'center', marginBottom: 16 },
    scanButtonDisabled: { backgroundColor: '#1a3a2a' },
    scanButtonText: { color: '#000000', fontSize: 20, fontWeight: '900', letterSpacing: 2 },
});