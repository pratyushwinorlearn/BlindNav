import { Magnetometer, Pedometer } from 'expo-sensors';
import { useEffect, useState } from 'react';

export const useSensorFusion = () => {
    const [heading, setHeading] = useState<number>(0);
    const [steps, setSteps] = useState<number>(0);
    const [isPedometerAvailable, setIsPedometerAvailable] = useState<boolean>(false);

    useEffect(() => {
        let magSubscription: any;
        let stepSubscription: any;

        const startSensors = async () => {
            // 1. Setup the Compass (Magnetometer)
            // We set the update interval to 500ms so it doesn't drain the battery or jitter too much
            Magnetometer.setUpdateInterval(500);
            magSubscription = Magnetometer.addListener((data) => {
                let { x, y } = data;
                // Calculate the angle in degrees (0 to 360)
                let angle = Math.atan2(y, x) * (180 / Math.PI);
                if (angle < 0) {
                    angle = angle + 360;
                }
                setHeading(Math.round(angle));
            });

            // 2. Setup the Step Counter (Pedometer)
            const isAvailable = await Pedometer.isAvailableAsync();
            setIsPedometerAvailable(isAvailable);

            if (isAvailable) {
                // We need to ask the user for physical activity permissions on Android
                const { status } = await Pedometer.requestPermissionsAsync();
                if (status === 'granted') {
                    stepSubscription = Pedometer.watchStepCount((result) => {
                        setSteps(result.steps);
                    });
                }
            }
        };

        startSensors();

        // Cleanup function when the component unmounts
        return () => {
            if (magSubscription) magSubscription.remove();
            if (stepSubscription) stepSubscription.remove();
        };
    }, []);

    // Helper function to turn degrees into plain English for a blind user
    const getDirectionText = (degrees: number): string => {
        if (degrees >= 315 || degrees < 45) return 'North';
        if (degrees >= 45 && degrees < 135) return 'East';
        if (degrees >= 135 && degrees < 225) return 'South';
        if (degrees >= 225 && degrees < 315) return 'West';
        return 'Unknown';
    };

    return {
        heading,
        direction: getDirectionText(heading),
        steps,
        isPedometerAvailable
    };
};