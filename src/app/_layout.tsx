import { Stack } from 'expo-router';
import { AppLock } from '../components/AppLock';

export default function RootLayout() {
    return (
        <AppLock>
            <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" />
            </Stack>
        </AppLock>
    );
}
