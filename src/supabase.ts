import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import 'react-native-url-polyfill/auto';

// TODO: Replace these with the actual URL and Key from your Supabase dashboard!
const supabaseUrl = 'https://vfresesrotronczeedjj.supabase.co';
const supabaseAnonKey = 'sb_publishable_e_sEerIm2pnsZq3pqAw0zQ_rfe4BazA';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});