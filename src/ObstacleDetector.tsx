import * as Speech from 'expo-speech';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { Camera, useCameraDevice, useCameraPermission, useFrameProcessor } from 'react-native-vision-camera';
import { Worklets } from 'react-native-worklets-core';
import { useResizePlugin } from 'vision-camera-resize-plugin';

export function ObstacleDetector({ isActive }: { isActive: boolean }) {
    const [statusText, setStatusText] = useState('✅ Path clear');
    const device = useCameraDevice('back');
    const { hasPermission, requestPermission } = useCameraPermission();

    // Load model
    const tfPlugin = useTensorflowModel(require('../assets/models/coco.tflite'));
    const actualModel = tfPlugin.model;
    const { resize } = useResizePlugin();
    const lastSpokenTime = useRef(0);

    const expectedDataType = actualModel?.inputs?.[0]?.dataType ?? 'uint8';
    const expectedWidth = actualModel?.inputs?.[0]?.shape?.[1] ?? 300;
    const expectedHeight = actualModel?.inputs?.[0]?.shape?.[2] ?? 300;

    // Automatically request permission if active
    useEffect(() => {
        if (isActive && !hasPermission) {
            requestPermission();
        }
    }, [isActive, hasPermission]);

    // Your perfect custom logic for calculating object area and threat level
    const updateStatus = Worklets.createRunOnJS((score: number, area: number) => {
        if (score >= 40) {
            if (area > 0.3) {
                setStatusText(`🛑 IMMINENT OBSTACLE! (${score}%)`);
                const now = Date.now();
                if (now - lastSpokenTime.current > 4000) {
                    lastSpokenTime.current = now;
                    Speech.speak('Stop! Obstacle immediately ahead.', {
                        language: 'en',
                        rate: 1.2,
                    });
                }
            } else if (area > 0.1) {
                setStatusText(`⚠️ Object approaching (${score}%)`);
            } else {
                setStatusText(`👀 Object far away (${score}%)`);
            }
        } else {
            setStatusText('✅ Path clear');
        }
    });

    const frameProcessor = useFrameProcessor((frame) => {
        'worklet';
        if (actualModel == null || !isActive) return; // Halt processing if not active
        try {
            const resizedData = resize(frame, {
                scale: { width: expectedWidth, height: expectedHeight },
                pixelFormat: 'rgb',
                dataType: expectedDataType
            });
            const result = actualModel.runSync([resizedData]);

            let boxes: number[] = [];
            let scores: number[] = [];

            for (let i = 0; i < result.length; i++) {
                const arr = result[i] as number[];
                if (arr && arr.length >= 40) boxes = arr;
                if (arr && arr.length >= 10 && arr.length < 40 && arr[0] <= 1.0) scores = arr;
            }

            let bestScore = 0;
            let bestIndex = 0;

            if (scores.length > 0) {
                for (let i = 0; i < scores.length; i++) {
                    if (scores[i] > bestScore) {
                        bestScore = scores[i];
                        bestIndex = i;
                    }
                }
            }

            let area = 0;
            if (boxes.length >= (bestIndex * 4 + 4)) {
                let ymin = boxes[bestIndex * 4];
                let xmin = boxes[bestIndex * 4 + 1];
                let ymax = boxes[bestIndex * 4 + 2];
                let xmax = boxes[bestIndex * 4 + 3];

                if (ymax > 1) {
                    ymin /= expectedHeight;
                    xmin /= expectedWidth;
                    ymax /= expectedHeight;
                    xmax /= expectedWidth;
                }

                area = (ymax - ymin) * (xmax - xmin);
            }

            updateStatus(Math.round(bestScore * 100), area);

        } catch (e) {
            updateStatus(0, 0);
        }
    }, [actualModel, expectedDataType, expectedWidth, expectedHeight, isActive]); // Added isActive to dependencies

    // If navigation is stopped, don't render the camera at all to save battery
    if (!isActive) return null;

    if (tfPlugin.state !== 'loaded' || !hasPermission || !device) {
        return (
            <View style={styles.debugContainer}>
                <Text style={{ color: 'white' }}>⏳ initializing AI Vision...</Text>
            </View>
        );
    }

    return (
        <View style={StyleSheet.absoluteFill}>
            <Camera
                style={StyleSheet.absoluteFill}
                device={device}
                isActive={isActive}
                frameProcessor={frameProcessor}
            />
            {/* Visual Status Badge pushed to the very top so it peeks out above the gesture pad */}
            <View style={[styles.statusBadge,
            statusText.includes('🛑') ? styles.dangerBadge :
                statusText.includes('⚠️') ? styles.warningBadge :
                    statusText.includes('👀') ? styles.infoBadge : styles.safeBadge]}>
                <Text style={styles.statusText}>{statusText}</Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    debugContainer: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#111'
    },
    statusBadge: {
        position: 'absolute',
        top: 50, // Moved to top so it doesn't hide behind the bottom map panel
        alignSelf: 'center',
        borderRadius: 8,
        paddingVertical: 8,
        paddingHorizontal: 16,
        alignItems: 'center',
        zIndex: 100
    },
    safeBadge: { backgroundColor: 'rgba(52, 199, 89, 0.85)' },
    infoBadge: { backgroundColor: 'rgba(0, 122, 255, 0.85)' },
    warningBadge: { backgroundColor: 'rgba(255, 149, 0, 0.85)' },
    dangerBadge: { backgroundColor: 'rgba(255, 59, 48, 0.85)' },
    statusText: { color: 'white', fontWeight: 'bold', fontSize: 14 }
});