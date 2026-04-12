import { Accelerometer, Magnetometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';

export function useSensorFusion() {
    const [heading, setHeading] = useState(0);

    // NEW: This freezes when you stop walking!
    const [walkingHeading, setWalkingHeading] = useState(0);

    const [steps, setSteps] = useState(0);
    const [direction, setDirection] = useState('N');

    const lastStepTime = useRef(0);
    const headingBuffer = useRef<number[]>([]);

    useEffect(() => {
        Magnetometer.setUpdateInterval(100);
        const magSub = Magnetometer.addListener((data) => {
            // Calculate basic compass heading
            let angle = Math.atan2(data.y, data.x) * (180 / Math.PI);

            // Adjust for phone holding position (usually needs a -90 offset depending on device)
            angle -= 90;
            if (angle < 0) angle += 360;

            const roundedAngle = Math.round(angle);
            setHeading(roundedAngle);

            // Maintain a sliding window of the last 10 compass readings (~1 second)
            headingBuffer.current.push(angle);
            if (headingBuffer.current.length > 10) headingBuffer.current.shift();

            // Simple Cardinal Direction
            if (roundedAngle >= 315 || roundedAngle < 45) setDirection('N');
            else if (roundedAngle >= 45 && roundedAngle < 135) setDirection('E');
            else if (roundedAngle >= 135 && roundedAngle < 225) setDirection('S');
            else setDirection('W');
        });

        // Step Detection & Movement Locking
        Accelerometer.setUpdateInterval(100);
        const accSub = Accelerometer.addListener((data) => {
            // Calculate total acceleration force (Gravity is normally ~1.0)
            const force = Math.sqrt(data.x * data.x + data.y * data.y + data.z * data.z);

            if (force > 1.2) { // Basic step impact threshold
                const now = Date.now();
                if (now - lastStepTime.current > 300) { // Debounce to prevent double-counting steps
                    setSteps((s) => s + 1);
                    lastStepTime.current = now;

                    // THE MAGIC: When a step happens, lock in the corridor's direction!
                    if (headingBuffer.current.length > 0) {
                        // We use Vector Averaging to prevent math bugs when crossing North (359° and 1°)
                        let sumX = 0, sumY = 0;
                        headingBuffer.current.forEach(h => {
                            sumX += Math.cos(h * Math.PI / 180);
                            sumY += Math.sin(h * Math.PI / 180);
                        });

                        let avgHeading = Math.atan2(sumY, sumX) * (180 / Math.PI);
                        if (avgHeading < 0) avgHeading += 360;

                        setWalkingHeading(Math.round(avgHeading));
                    }
                }
            }
        });

        return () => {
            magSub.remove();
            accSub.remove();
        };
    }, []);

    return { heading, walkingHeading, direction, steps };
}