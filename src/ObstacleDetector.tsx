import * as Speech from 'expo-speech';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { Camera, useCameraDevice, useCameraPermission, useFrameProcessor } from 'react-native-vision-camera';
import { Worklets } from 'react-native-worklets-core';
import { useResizePlugin } from 'vision-camera-resize-plugin';

export function ObstacleDetector({ isActive }: { isActive: boolean }) {
    const [isCameraOpen, setIsCameraOpen] = useState(false);
    const [statusText, setStatusText] = useState('✅ Path clear');
    const device = useCameraDevice('back');
    const { hasPermission, requestPermission } = useCameraPermission();
    const tfPlugin = useTensorflowModel(require('../assets/models/coco.tflite'));
    const actualModel = tfPlugin.model;
    const { resize } = useResizePlugin();
    const lastSpokenTime = useRef(0);

    const expectedDataType = actualModel?.inputs?.[0]?.dataType ?? 'uint8';
    const expectedWidth = actualModel?.inputs?.[0]?.shape?.[1] ?? 300;
    const expectedHeight = actualModel?.inputs?.[0]?.shape?.[2] ?? 300;

    useEffect(() => {
        if (isCameraOpen && !hasPermission) requestPermission();
    }, [isCameraOpen, hasPermission]);

    const updateStatus = Worklets.createRunOnJS((score: number) => {
        if (score >= 40) {
            setStatusText(`⚠️ Obstacle ahead ${score}%`);
            const now = Date.now();
            if (now - lastSpokenTime.current > 4000) {
                lastSpokenTime.current = now;
                Speech.speak('Obstacle ahead, be careful', {
                    language: 'en',
                    rate: 1.2,
                });
            }
        } else if (score >= 20) {
            setStatusText(`⚠️ Object nearby ${score}%`);
        } else {
            setStatusText('✅ Path clear');
        }
    });

    const frameProcessor = useFrameProcessor((frame) => {
        'worklet';
        if (actualModel == null) return;
        try {
            const resizedData = resize(frame, {
                scale: { width: expectedWidth, height: expectedHeight },
                pixelFormat: 'rgb',
                dataType: expectedDataType
            });
            const result = actualModel.runSync([resizedData]);
            let bestScore = 0;
            for (let i = 0; i < result.length; i++) {
                const arr = result[i] as number[];
                if (arr && arr.length > 0) {
                    const s = arr[0];
                    if (s > 0 && s <= 1 && s > bestScore) {
                        bestScore = s;
                    }
                }
            }
            updateStatus(Math.round(bestScore * 100));
        } catch (e) {
            updateStatus(0);
        }
    }, [actualModel, expectedDataType, expectedWidth, expectedHeight, updateStatus]);

    if (!isCameraOpen) {
        return (
            <TouchableOpacity style={styles.openButton} onPress={() => setIsCameraOpen(true)}>
                <Text style={styles.openButtonText}>📷 Open AI Scanner</Text>
            </TouchableOpacity>
        );
    }

    if (tfPlugin.state !== 'loaded') {
        return (
            <View style={styles.debugContainer}>
                <Text style={{ color: 'white' }}>⏳ Loading AI Model...</Text>
            </View>
        );
    }

    if (!hasPermission || !device) {
        return (
            <View style={styles.debugContainer}>
                <Text style={{ color: 'white' }}>Requesting Camera Permission...</Text>
            </View>
        );
    }

    return (
        <View style={styles.cameraWrapper}>
            <View style={styles.cameraContainer}>
                <Camera
                    style={StyleSheet.absoluteFill}
                    device={device}
                    isActive={true}
                    frameProcessor={frameProcessor}
                />
                <View style={[styles.statusBadge,
                statusText.includes('⚠️') ? styles.dangerBadge : styles.safeBadge]}>
                    <Text style={styles.statusText}>{statusText}</Text>
                </View>
            </View>
            <TouchableOpacity style={styles.closeButton} onPress={() => setIsCameraOpen(false)}>
                <Text style={styles.closeButtonText}>Close Scanner</Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    cameraWrapper: { alignItems: 'center', marginTop: 20 },
    cameraContainer: { width: 280, height: 280, borderRadius: 15, overflow: 'hidden', backgroundColor: 'black', position: 'relative' },
    debugContainer: { width: 280, height: 280, justifyContent: 'center', alignItems: 'center', backgroundColor: '#333', borderRadius: 15, marginTop: 20 },
    openButton: { backgroundColor: '#5E5CE6', paddingVertical: 15, paddingHorizontal: 30, borderRadius: 12, marginTop: 20, alignItems: 'center' },
    openButtonText: { color: 'white', fontSize: 16, fontWeight: 'bold' },
    closeButton: { marginTop: 15, backgroundColor: '#ff3b30', paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8 },
    closeButtonText: { color: 'white', fontWeight: 'bold' },
    statusBadge: { position: 'absolute', bottom: 10, left: 10, right: 10, borderRadius: 8, padding: 8, alignItems: 'center' },
    safeBadge: { backgroundColor: 'rgba(52, 199, 89, 0.85)' },
    dangerBadge: { backgroundColor: 'rgba(255, 59, 48, 0.85)' },
    statusText: { color: 'white', fontWeight: 'bold', fontSize: 14 }
});