# BlindNav (WalkAble)

BlindNav is an accessible indoor-navigation mobile app designed to help visually impaired users explore mapped indoor spaces. It combines Wi-Fi signal fingerprinting, phone motion and compass sensors, spoken turn-by-turn directions, haptic feedback, and on-device camera-based obstacle alerts.

The project was developed for **Hackaccino 2026**.

> **Important safety note:** BlindNav is an assistive prototype, not a certified mobility aid. Indoor location estimates, obstacle detection, and step-based directions can be wrong or delayed. Always use a white cane, guide dog, or other established mobility aid as appropriate, and do not rely on this app as the sole means of avoiding hazards.

## Features

- **Accessible gesture-based home screen:** swipe in four directions to open Survey, Train, Navigate, and Builder; speech and haptics announce actions.
- **Indoor positioning:** records Wi-Fi RSSI fingerprints for named locations and uses a K-nearest-neighbours (KNN) classifier to estimate the current mapped location.
- **Survey and map building:** create venues, buildings/areas, floors or corridors, room/location labels, and Wi-Fi fingerprint samples.
- **Route planning:** connect mapped locations with paths and use A* graph search to generate a route and spoken directional instructions.
- **Sensor assistance:** accelerometer and magnetometer readings estimate steps and device heading; a smoothed heading is used when generating instructions.
- **Obstacle alerts:** a bundled TensorFlow Lite model runs on camera frames and reports approximate object proximity using detection confidence and bounding-box area.
- **Voice and haptic feedback:** uses text-to-speech, vibration, and haptic feedback for status and navigation prompts.
- **Community map sharing:** publish venue maps to Supabase and browse or download maps shared by other users.
- **Calibration and data management:** adjust the spoken step multiplier, manage labels, and clear local fingerprint data.
- **Quick location widget:** a standalone React Native widget can scan and announce the estimated current location.

## How it works

### 1. Survey a venue

Create a venue and add location labels. At each location, collect Wi-Fi signal readings and associate them with that label. The app stores the access-point BSSIDs and RSSI levels as fingerprints, together with map coordinates and venue metadata.

### 2. Estimate the current location

During navigation, the app scans nearby Wi-Fi networks and compares their signal levels with the stored fingerprints using KNN. A prediction smoother helps reduce rapid changes between labels.

The Wi-Fi scanner requests foreground location permission because Android requires location permission for Wi-Fi scan results. Indoor positioning requires a surveyed map with usable fingerprints.

### 3. Build routes

Connect locations with edges in the map. Each edge stores a traversal cost and a heading. The pathfinding module uses A* search to find a route between the current location and the selected destination, then converts edge headings into spoken turn instructions.

### 4. Detect potential obstacles

When navigation is active, the camera frame processor resizes frames and runs the bundled `assets/models/coco.tflite` model using TensorFlow Lite. The app uses detection confidence and estimated bounding-box area to show a status and may speak an urgent obstacle warning.

This is a prototype-level warning system. It does not guarantee that all obstacles, drop-offs, moving objects, or hazards will be detected.

## Technology stack

- **Mobile app:** React Native 0.81, Expo SDK 54, TypeScript, Expo Router
- **Indoor signals:** `react-native-wifi-reborn`, Expo Location
- **Position estimation:** custom KNN and prediction smoothing in TypeScript
- **Routing:** custom A* pathfinding
- **Sensors:** Expo Sensors (accelerometer and magnetometer)
- **Computer vision:** React Native Vision Camera, `react-native-fast-tflite`, Vision Camera Resize Plugin
- **Accessibility feedback:** Expo Speech, React Native TTS, Expo Haptics
- **Local persistence:** Expo File System and AsyncStorage
- **Cloud maps:** Supabase

## Repository structure

```text
BlindNav/
├── app/
│   ├── (tabs)/
│   │   ├── index.tsx        # Gesture-based home hub
│   │   ├── navigate.tsx     # Indoor navigation and obstacle detection
│   │   ├── survey.tsx       # Venue and Wi-Fi fingerprint survey
│   │   ├── train.tsx        # Fingerprint model validation/training view
│   │   ├── builder.tsx      # Browse, publish, and sync community maps
│   │   ├── settings.tsx     # Calibration and data management
│   │   └── _layout.tsx
│   ├── _layout.tsx
│   └── modal.tsx
├── assets/
│   └── models/
│       └── coco.tflite      # On-device object-detection model
├── components/              # Shared UI components
├── constants/               # Theme constants
├── hooks/                   # UI hooks
├── src/
│   ├── ObstacleDetector.tsx # Camera and TFLite obstacle alerts
│   ├── WifiScanner.ts       # Wi-Fi scanning and location API calls
│   ├── knn.ts               # KNN fingerprint matching and smoothing
│   ├── pathfinding.ts       # A* route calculation and instructions
│   ├── storage.ts           # Local map storage and Supabase map sync
│   ├── supabase.ts          # Supabase client
│   ├── useSensorFusion.ts   # Compass heading and step estimation
│   └── WidgetTaskHandler.ts # Widget location scan and speech
├── widget/
│   └── BlindNavWidget.tsx   # Quick location widget UI
├── app.json
├── package.json
└── package-lock.json
```

## Requirements

- Node.js and npm
- Android Studio and Android SDK for a native Android build
- A physical Android device is recommended; Wi-Fi scanning, camera processing, and motion sensors are device capabilities that are not fully available in a standard web preview or simulator.
- Camera and foreground location permissions
- A surveyed indoor map for the venue you want to navigate

The project includes native modules for Wi-Fi scanning, camera processing, and TensorFlow Lite. A native development build is required for those features; Expo Go does not include every native dependency used here.

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/pratyushwinorlearn/BlindNav.git
   cd BlindNav
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Generate and run the native Android project:

   ```bash
   npx expo prebuild
   npx expo run:android
   ```

   Make sure Android Studio has a compatible Android SDK and that an Android device or emulator is available. For Wi-Fi scanning and camera-based features, test on a physical device.

4. To start the Expo development server:

   ```bash
   npx expo start
   ```

   The package also defines `npm run android`, `npm run ios`, `npm run web`, and `npm run lint`. Native functionality depends on the platform and installed native modules; the web target is not a substitute for Android hardware testing.

## Using the app

1. Open the app and follow the spoken instructions on the main gesture hub.
2. Open **Survey** to create a venue and collect Wi-Fi fingerprints for each named location.
3. Add connections between locations in the map builder so the route planner has paths to follow.
4. Open **Train** to review the available fingerprint data and its validation result.
5. Open **Navigate**, select a mapped destination, and start navigation.
6. Use **Builder** to browse community maps or publish and sync your venue.
7. Open **Settings** to calibrate the step multiplier or manage stored fingerprints.

The home hub uses directional swipes: up for Survey, left for Train, right for Navigate, and down for Builder. Individual screens provide spoken gesture instructions; long-press the main interaction area where supported to hear the available controls.

## Data and configuration

### Local data

Venue definitions, Wi-Fi fingerprints, map edges, the active venue, and step calibration are stored locally in a JSON file named `blindnav_data.json` in the app's document directory.

### Cloud maps

The app uses Supabase to browse, publish, and download community maps through the `published_maps` table. To use cloud sharing in your own deployment:

- Configure a Supabase project and its `published_maps` table to match the map fields used in `src/storage.ts`.
- Review and configure Supabase Row Level Security (RLS) policies for your intended access model.
- Keep privileged service-role credentials out of the mobile app. Only a publishable/anonymous client key should be embedded in a client application, with access controlled by RLS.

### Wi-Fi location service

`src/WifiScanner.ts` contains the location service endpoint used by the app. The project currently references a hosted API at `https://blind-nav-api.onrender.com`. If you run your own backend, update the endpoint and ensure its request and response format matches the scanner implementation.

### Permissions

Android app configuration requests permissions related to location, Wi-Fi state, activity recognition, audio recording, camera access, and accessibility services. The operating system may require users to grant permissions at runtime. Only enable and request permissions needed for the features you use, and explain their purpose clearly to users.

## Development checks

Run the linter with:

```bash
npm run lint
```

There is no automated test suite defined in the current package scripts. Validate changes on a physical device, especially Wi-Fi scanning, camera inference, sensor readings, speech output, haptics, and route updates.

## Current limitations

- Wi-Fi fingerprinting depends on the venue being surveyed and on environmental conditions; signal strength can change as people and objects move.
- A* routing is only as useful as the map graph and edge costs entered by the surveyor.
- Step counting and compass heading are estimates and can drift with device placement, sensor noise, and walking style.
- The obstacle detector's confidence and bounding-box area are heuristics, not a validated measure of collision risk or safe distance.
- The app cannot guarantee safe navigation and should not replace established mobility aids or human assistance.
- Native feature availability differs by platform; Android on a physical device is the primary target implied by the current permissions and dependencies.

## Contributing

Contributions, bug reports, and accessibility feedback are welcome. For larger changes, open an issue first to discuss the proposed approach. When testing accessibility changes, include feedback from people with relevant lived experience and avoid claiming safety improvements without appropriate evaluation.

## License

No license file is currently included in this repository. Unless a license is added, standard copyright restrictions apply to reuse and redistribution.

---

**Repository:** https://github.com/pratyushwinorlearn/BlindNav
