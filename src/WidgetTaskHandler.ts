import Tts from 'react-native-tts';
import { scanAndLocate } from './WifiScanner';

// Initialize TTS Configuration
Tts.setDefaultLanguage('en-US');
Tts.setDefaultRate(0.5); // Slower rate for better accessibility

/**
 * Handles the background/foreground task of scanning WiFi,
 * determining location, and speaking it aloud.
 */
export const performLocationUpdate = async () => {
  try {
    const locationData = await scanAndLocate();
    
    if (locationData && locationData.location) {
      const message = `You are currently at ${locationData.location}.`;
      console.log('Location resolved:', locationData);
      
      // Speak the location aloud
      Tts.speak(message);
      
      return locationData;
    } else {
      console.warn('Location data could not be resolved from WiFi scan.');
      Tts.speak("Could not determine your location. Please try again.");
      return null;
    }
  } catch (error) {
    console.error('Task handler encountered an error:', error);
    Tts.speak("An error occurred while scanning for your location.");
    return null;
  }
};
