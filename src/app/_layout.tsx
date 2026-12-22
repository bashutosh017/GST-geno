
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { Stack } from 'expo-router';
import * as Updates from 'expo-updates';

import { AppLock } from '../components/AppLock';

export default function RootLayout() {
    const [updateAvailable, setUpdateAvailable] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let mounted = true;

        async function checkForUpdate() {
            try {
                if (!Updates.isEnabled) return;

                const result = await Updates.checkForUpdateAsync();

                if (mounted && result.isAvailable) {
                    setUpdateAvailable(true);
                }
            } catch (err) {
                console.log('Update check failed:', err);
            }
        }

        checkForUpdate();

        return () => {
            mounted = false;
        };
    }, []);

    async function downloadUpdate() {
        try {
            setDownloading(true);
            setError('');

            const result = await Updates.fetchUpdateAsync();

            if (result.isNew) {
                setDownloaded(true);
            } else {
                setError('No new update was downloaded.');
            }
        } catch (err) {
            console.log('Update download failed:', err);
            setError('Download failed. Please try again.');
        } finally {
            setDownloading(false);
        }
    }

    async function restartApp() {
        try {
            await Updates.reloadAsync();
        } catch (err) {
            console.log('App restart failed:', err);
            setError('Restart failed. Please restart the app manually.');
        }
    }

    return (
        <AppLock>
            <View style={styles.container}>
                <Stack screenOptions={{ headerShown: false }}>
                    <Stack.Screen name="(tabs)" />
                </Stack>

                {updateAvailable && (
                    <View style={styles.banner}>
                        <View style={styles.content}>
                            <Text style={styles.title}>
                                🎉 New Update Available!
                            </Text>

                            <Text style={styles.description}>
                                A new version of GST-geno is ready.
                            </Text>

                            {error ? (
                                <Text style={styles.error}>{error}</Text>
                            ) : null}

                            {downloaded ? (
                                <Pressable
                                    style={styles.button}
                                    onPress={restartApp}
                                >
                                    <Text style={styles.buttonText}>
                                        Restart Now
                                    </Text>
                                </Pressable>
                            ) : (
                                <Pressable
                                    style={styles.button}
                                    onPress={downloadUpdate}
                                    disabled={downloading}
                                >
                                    {downloading ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.buttonText}>
                                            Download Update
                                        </Text>
                                    )}
                                </Pressable>
                            )}
                        </View>
                    </View>
                )}
            </View>
        </AppLock>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    banner: {
        position: 'absolute',
        top: 45,
        left: 16,
        right: 16,
        zIndex: 9999,
        elevation: 20,
        backgroundColor: '#0c1b37',
        borderRadius: 16,
        padding: 18,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
    },
    content: {
        gap: 10,
    },
    title: {
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: 'bold',
    },
    description: {
        color: '#CBD5E1',
        fontSize: 13,
    },
    button: {
        backgroundColor: '#2563EB',
        padding: 13,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 4,
    },
    buttonText: {
        color: '#FFFFFF',
        fontWeight: 'bold',
        fontSize: 14,
    },
    error: {
        color: '#FCA5A5',
        fontSize: 12,
    },
});
