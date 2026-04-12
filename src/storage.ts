import { documentDirectory, getInfoAsync, readAsStringAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { supabase } from './supabase';

export interface Fingerprint {
  id: string;
  venueId: string;
  label: string;
  folder?: string;
  subFolder?: string;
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

export interface CloudMap {
  id: string;
  name: string;
  building: string;
  block: string;
  floor: string;
  created_by: string;
  created_at: string;
  fingerprints?: Fingerprint[];
  edges?: Edge[];
}

const STORAGE_FILE = (documentDirectory || 'file:///') + 'blindnav_data.json';

export interface StorageData {
  venues: Venue[];
  activeVenueId: string | null;
  fingerprints: Fingerprint[];
  edges: Edge[];
  groqApiKey?: string;
  stepMultiplier: number;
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
        stepMultiplier: 1.0
      };
    }
    const dataStr = await readAsStringAsync(STORAGE_FILE);
    const parsedData = JSON.parse(dataStr);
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

export const publishVenueToCloud = async (
  venueId: string,
  building: string,
  block: string,
  floor: string,
  createdBy: string
) => {
  const data = await loadData();
  const venue = data.venues.find(v => v.id === venueId);
  const localFps = data.fingerprints.filter(fp => fp.venueId === venueId);
  const localEdges = data.edges.filter(e => e.venueId === venueId);

  if (!venue) throw new Error('Venue not found in local storage.');
  if (localFps.length === 0) throw new Error('Cannot publish an empty map. Survey first.');

  const { data: cloudData } = await supabase
    .from('published_maps')
    .select('fingerprints, edges')
    .eq('id', venueId)
    .single();

  let mergedFps = [...localFps];
  let mergedEdges = [...localEdges];

  if (cloudData) {
    const fpMap = new Map();
    (cloudData.fingerprints || []).forEach((fp: Fingerprint) => fpMap.set(fp.id, fp));
    localFps.forEach(fp => fpMap.set(fp.id, fp));
    mergedFps = Array.from(fpMap.values());

    const edgeMap = new Map();
    (cloudData.edges || []).forEach((e: Edge) => edgeMap.set(e.id, e));
    localEdges.forEach(e => edgeMap.set(e.id, e));
    mergedEdges = Array.from(edgeMap.values());
  }

  const { error } = await supabase.from('published_maps').upsert({
    id: venue.id,
    name: venue.name,
    building: building.trim() || venue.name,
    block: block.trim() || 'Default',
    floor: floor.trim() || 'Floor 1',
    created_by: createdBy.trim() || 'anonymous',
    fingerprints: mergedFps,
    edges: mergedEdges,
  });

  if (error) throw error;

  const newData = { ...data };
  newData.fingerprints = data.fingerprints.filter(fp => fp.venueId !== venueId).concat(mergedFps);
  newData.edges = data.edges.filter(e => e.venueId !== venueId).concat(mergedEdges);
  await saveData(newData);
};

export const fetchCloudVenues = async (): Promise<CloudMap[]> => {
  const { data, error } = await supabase
    .from('published_maps')
    .select('id, name, building, block, floor, created_by, created_at')
    .order('building', { ascending: true });

  if (error) throw error;
  return data as CloudMap[];
};

export const downloadVenueFromCloud = async (cloudVenueId: string) => {
  const { data: cloudData, error } = await supabase
    .from('published_maps')
    .select('*')
    .eq('id', cloudVenueId)
    .single();

  if (error || !cloudData) throw new Error('Could not download map.');

  const localData = await loadData();

  const hasVenue = localData.venues.some(v => v.id === cloudData.id);
  if (!hasVenue) {
    localData.venues.push({ id: cloudData.id, name: cloudData.name });
  }

  localData.fingerprints = localData.fingerprints.filter(fp => fp.venueId !== cloudData.id);
  localData.edges = localData.edges.filter(e => e.venueId !== cloudData.id);
  localData.fingerprints.push(...(cloudData.fingerprints || []));
  localData.edges.push(...(cloudData.edges || []));
  localData.activeVenueId = cloudData.id;

  await saveData(localData);
  return cloudData;
};