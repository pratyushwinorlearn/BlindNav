import { documentDirectory, getInfoAsync, readAsStringAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { supabase } from './supabase';

export interface Fingerprint {
  id: string;
  venueId: string;
  label: string;
  x: number;
  y: number;
  signals: Record<string, number>;
  timestamp: number;
}

export interface Edge {
  id: string;
  venueId: string;
  fromNodeLabel: string;
  toNodeLabel: string;
  cost: number;
  heading: number;
}

export interface Venue {
  id: string;
  name: string;
}

const STORAGE_FILE = (documentDirectory || 'file:///') + 'blindnav_data.json';

export interface StorageData {
  venues: Venue[];
  activeVenueId: string | null;
  fingerprints: Fingerprint[];
  edges: Edge[];
  groqApiKey?: string;
  stepMultiplier: number; // NEW: Personal stride calibration
}

export const loadData = async (): Promise<StorageData> => {
  try {
    const fileInfo = await getInfoAsync(STORAGE_FILE);
    if (!fileInfo.exists) {
      return {
        venues: [{ id: 'default', name: 'Default Venue' }],
        activeVenueId: 'default',
        fingerprints: [],
        edges: [],
        stepMultiplier: 1.0 // Default 1-to-1 ratio
      };
    }
    const dataStr = await readAsStringAsync(STORAGE_FILE);
    const parsedData = JSON.parse(dataStr);

    // Safety checks for older save files
    if (!parsedData.edges) parsedData.edges = [];
    if (parsedData.stepMultiplier === undefined) parsedData.stepMultiplier = 1.0;

    return parsedData;
  } catch (e) {
    console.error('Failed to load data', e);
    return { venues: [], activeVenueId: null, fingerprints: [], edges: [], stepMultiplier: 1.0 };
  }
};

export const saveData = async (data: StorageData) => {
  try {
    await writeAsStringAsync(STORAGE_FILE, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to save data', e);
  }
};

// ==========================================
// NEW: CLOUD FUNCTIONS
// ==========================================

export const publishVenueToCloud = async (venueId: string) => {
  const data = await loadData();
  const venue = data.venues.find(v => v.id === venueId);
  const fingerprints = data.fingerprints.filter(fp => fp.venueId === venueId);
  const edges = data.edges.filter(e => e.venueId === venueId);

  if (!venue) throw new Error("Venue not found in local storage.");
  if (fingerprints.length === 0) throw new Error("Cannot publish an empty map.");

  // Upsert means it will Insert it, or Update it if it already exists!
  const { error } = await supabase.from('published_maps').upsert({
    id: venue.id,
    name: venue.name,
    fingerprints: fingerprints,
    edges: edges
  });

  if (error) throw error;
};

export const fetchCloudVenues = async () => {
  const { data, error } = await supabase
    .from('published_maps')
    .select('id, name, created_at')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
};

export const downloadVenueFromCloud = async (cloudVenueId: string) => {
  const { data: cloudData, error } = await supabase
    .from('published_maps')
    .select('*')
    .eq('id', cloudVenueId)
    .single();

  if (error || !cloudData) throw new Error("Could not download map.");

  const localData = await loadData();

  // Check if we already have this venue
  const hasVenue = localData.venues.some(v => v.id === cloudData.id);
  if (!hasVenue) {
    localData.venues.push({ id: cloudData.id, name: cloudData.name });
  }

  // Remove old fingerprints/edges for this venue so we don't duplicate
  localData.fingerprints = localData.fingerprints.filter(fp => fp.venueId !== cloudData.id);
  localData.edges = localData.edges.filter(e => e.venueId !== cloudData.id);

  // Inject the downloaded ones
  localData.fingerprints.push(...cloudData.fingerprints);
  localData.edges.push(...cloudData.edges);

  // Set it as active!
  localData.activeVenueId = cloudData.id;

  await saveData(localData);
};