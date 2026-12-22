import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState
} from 'react';
import {
    ActivityIndicator,
    AppState,
    BackHandler,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const PIN_KEY = 'gst-geno-app-lock-pin';
const FAILED_ATTEMPTS_KEY = 'gst-geno-app-lock-failed-attempts';
const LOCKOUT_UNTIL_KEY = 'gst-geno-app-lock-until';

type LockPhase = 'loading' | 'setup' | 'locked' | 'unlocked' | 'error';

interface AppLockProps {
    children: React.ReactNode;
}

const AppLockedContext = createContext(false);

// Native modals draw above the lock screen, so they must hide while locked.
export function useAppLocked() {
    return useContext(AppLockedContext);
}

export function AppLock({ children }: AppLockProps) {
    const [phase, setPhase] = useState<LockPhase>('loading');
    // Once unlocked, screens stay mounted so unsaved work survives a relock.
    const [hasUnlocked, setHasUnlocked] = useState(false);
    const [pinInput, setPinInput] = useState('');
    const [pendingPin, setPendingPin] = useState('');
    const [confirmingPin, setConfirmingPin] = useState(false);
    const [message, setMessage] = useState('');
    const [biometricsAvailable, setBiometricsAvailable] = useState(false);
    const [biometricLoading, setBiometricLoading] = useState(false);
    const [lockoutUntil, setLockoutUntil] = useState(0);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    const pinRef = useRef<string | null>(null);
    const appState = useRef<string | null | undefined>(AppState.currentState);
    const autoPromptAttempted = useRef(false);
    const authenticationInProgress = useRef(false);
    const [appIsActive, setAppIsActive] = useState(
        AppState.currentState === 'active'
    );

    const initialize = useCallback(async () => {
        setPhase('loading');
        setMessage('');

        if (Platform.OS === 'web') {
            return;
        }

        try {
            const [savedPin, hasHardware, isEnrolled, savedLockout] =
                await Promise.all([
                    SecureStore.getItemAsync(PIN_KEY),
                    LocalAuthentication.hasHardwareAsync(),
                    LocalAuthentication.isEnrolledAsync(),
                    SecureStore.getItemAsync(LOCKOUT_UNTIL_KEY)
                ]);

            const until = Number(savedLockout) || 0;
            pinRef.current = savedPin;
            setBiometricsAvailable(hasHardware && isEnrolled);
            setLockoutUntil(until);
            setRemainingSeconds(
                Math.max(0, Math.ceil((until - Date.now()) / 1000))
            );
            setPhase(savedPin ? 'locked' : 'setup');
        } catch (error) {
            console.error('App lock initialization failed:', error);
            setMessage('Secure storage could not be opened. Retry to continue.');
            setPhase('error');
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            void initialize();
        }, 0);

        const subscription = AppState.addEventListener('change', nextState => {
            const wasActive = appState.current === 'active';

            if (nextState !== 'active') {
                setAppIsActive(false);
            } else {
                setAppIsActive(true);
            }

            if (
                nextState !== 'active' &&
                pinRef.current &&
                !authenticationInProgress.current
            ) {
                autoPromptAttempted.current = false;
                setPinInput('');
                setMessage('');
                setPhase('locked');
            } else if (
                nextState === 'active' &&
                !wasActive &&
                pinRef.current &&
                !authenticationInProgress.current
            ) {
                autoPromptAttempted.current = false;
                setPinInput('');
                setMessage('');
                setPhase('locked');
            }

            appState.current = nextState;
        });

        return () => {
            clearTimeout(timer);
            subscription.remove();
        };
    }, [initialize]);

    useEffect(() => {
        if (!lockoutUntil) {
            return;
        }

        const timer = setInterval(() => {
            setRemainingSeconds(
                Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000))
            );
        }, 1000);

        return () => clearInterval(timer);
    }, [lockoutUntil]);

    if (phase === 'unlocked' && !hasUnlocked) {
        setHasUnlocked(true);
    }

    const locked = phase !== 'unlocked';

    useEffect(() => {
        if (!hasUnlocked || !locked) {
            return;
        }

        Keyboard.dismiss();

        // Back leaves the app instead of moving the hidden screens.
        const subscription = BackHandler.addEventListener(
            'hardwareBackPress',
            () => {
                BackHandler.exitApp();
                return true;
            }
        );

        return () => subscription.remove();
    }, [hasUnlocked, locked]);

    const unlockWithBiometrics = useCallback(async (resetPin = false) => {
        if (!biometricsAvailable || authenticationInProgress.current) {
            return;
        }

        authenticationInProgress.current = true;
        setBiometricLoading(true);
        setMessage('');

        try {
            const result = await LocalAuthentication.authenticateAsync({
                promptMessage: resetPin
                    ? 'Verify your identity to reset the app PIN'
                    : 'Unlock GST-geno',
                biometricsSecurityLevel: 'strong',
                disableDeviceFallback: true,
                cancelLabel: 'Use app PIN'
            });

            if (result.success) {
                if (resetPin) {
                    setPinInput('');
                    setPendingPin('');
                    setConfirmingPin(false);
                    setPhase('setup');
                } else {
                    setPinInput('');
                    setPhase('unlocked');
                }

                await SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY);
                await SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY);
                setLockoutUntil(0);
                setRemainingSeconds(0);
            } else if (result.error !== 'user_cancel') {
                setMessage('Biometric verification failed. Use your app PIN.');
            }
        } catch (error) {
            console.error('Biometric unlock failed:', error);
            setMessage('Biometric unlock failed. Use your app PIN.');
        } finally {
            authenticationInProgress.current = false;
            setBiometricLoading(false);
        }
    }, [biometricsAvailable]);

    useEffect(() => {
        if (phase === 'unlocked') {
            autoPromptAttempted.current = false;
        }

        if (
            phase === 'locked' &&
            appIsActive &&
            biometricsAvailable &&
            !autoPromptAttempted.current
        ) {
            autoPromptAttempted.current = true;
            void unlockWithBiometrics();
        }
    }, [appIsActive, biometricsAvailable, phase, unlockWithBiometrics]);

    async function savePin(pin: string) {
        try {
            await SecureStore.setItemAsync(PIN_KEY, pin);
            await SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY);
            await SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY);
            pinRef.current = pin;
            setLockoutUntil(0);
            setRemainingSeconds(0);
            setPinInput('');
            setPendingPin('');
            setConfirmingPin(false);
            setMessage('');
            setPhase('unlocked');
        } catch (error) {
            console.error('App PIN save failed:', error);
            setMessage('PIN could not be saved securely. Please try again.');
        }
    }

    async function handleSetup() {
        if (pinInput.length !== 6) {
            setMessage('Choose a six-digit app PIN.');
            return;
        }

        if (!confirmingPin) {
            setPendingPin(pinInput);
            setPinInput('');
            setConfirmingPin(true);
            setMessage('Enter the same six-digit PIN again.');
            return;
        }

        if (pinInput !== pendingPin) {
            setPendingPin('');
            setPinInput('');
            setConfirmingPin(false);
            setMessage('PINs did not match. Start again.');
            return;
        }

        await savePin(pinInput);
    }

    async function handleUnlock() {
        if (remainingSeconds > 0) {
            return;
        }

        if (pinInput.length !== 6) {
            setMessage('Enter your six-digit app PIN.');
            return;
        }

        try {
            const storedPin = await SecureStore.getItemAsync(PIN_KEY);

            if (storedPin && storedPin === pinInput) {
                await SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY);
                await SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY);
                setLockoutUntil(0);
                setRemainingSeconds(0);
                setPinInput('');
                setMessage('');
                setPhase('unlocked');
                return;
            }

            const savedFailures = Number(
                await SecureStore.getItemAsync(FAILED_ATTEMPTS_KEY)
            ) || 0;
            const failures = savedFailures + 1;
            await SecureStore.setItemAsync(
                FAILED_ATTEMPTS_KEY,
                String(failures)
            );

            if (failures % 5 === 0) {
                const lockoutMs = Math.min(
                    30_000 * 2 ** Math.floor(failures / 5 - 1),
                    300_000
                );
                const until = Date.now() + lockoutMs;

                await SecureStore.setItemAsync(
                    LOCKOUT_UNTIL_KEY,
                    String(until)
                );
                setLockoutUntil(until);
                setRemainingSeconds(
                    Math.ceil((until - Date.now()) / 1000)
                );
            }

            setPinInput('');
            setMessage('Incorrect PIN. Try again or use biometrics.');
        } catch (error) {
            console.error('App PIN verification failed:', error);
            setMessage('PIN verification failed. Retry or use biometrics.');
        }
    }

    if (Platform.OS === 'web') {
        return (
            <View style={styles.centered}>
                <Text style={styles.title}>Mobile app required</Text>
                <Text style={styles.body}>
                    App locking uses secure device storage and biometrics,
                    which are only available in the Android and iOS app.
                    Open GST-geno on a mobile device to access invoice data.
                </Text>
            </View>
        );
    }

    const lockScreen = (
        <View style={styles.root}>
            {phase === 'loading' ? (
                <View style={styles.centered}>
                    <ActivityIndicator size="large" color="#1D4ED8" />
                    <Text style={styles.body}>Preparing app security…</Text>
                </View>
            ) : (
                <KeyboardAvoidingView
                    style={styles.centered}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <View style={styles.card}>
                        <Text style={styles.title}>
                            {phase === 'setup'
                                ? 'Set up your app lock'
                                : phase === 'error'
                                    ? 'App locked'
                                    : 'Unlock GST-geno'}
                        </Text>

                        <Text style={styles.body}>
                            {phase === 'setup'
                                ? confirmingPin
                                    ? 'Confirm your six-digit app PIN.'
                                    : 'Create a six-digit PIN. You can use biometrics when available.'
                                : phase === 'error'
                                    ? message
                                    : 'Use biometrics or enter your six-digit app PIN.'}
                        </Text>

                        {phase !== 'error' && (
                            <>
                                <TextInput
                                    style={styles.pinInput}
                                    value={pinInput}
                                    onChangeText={value =>
                                        setPinInput(
                                            value.replace(/\D/g, '').slice(0, 6)
                                        )
                                    }
                                    placeholder="••••••"
                                    keyboardType="number-pad"
                                    secureTextEntry
                                    maxLength={6}
                                    accessibilityLabel="Six-digit app PIN"
                                    onSubmitEditing={() =>
                                        phase === 'setup'
                                            ? void handleSetup()
                                            : void handleUnlock()
                                    }
                                />

                                <TouchableOpacity
                                    style={styles.primaryButton}
                                    onPress={() =>
                                        phase === 'setup'
                                            ? void handleSetup()
                                            : void handleUnlock()
                                    }
                                    disabled={
                                        biometricLoading ||
                                        (phase === 'locked' && remainingSeconds > 0)
                                    }
                                >
                                    <Text style={styles.primaryButtonText}>
                                        {phase === 'setup'
                                            ? confirmingPin
                                                ? 'Confirm PIN'
                                                : 'Continue'
                                            : remainingSeconds > 0
                                                ? `Try again in ${remainingSeconds}s`
                                                : 'Unlock with PIN'}
                                    </Text>
                                </TouchableOpacity>
                            </>
                        )}

                        {phase === 'locked' && biometricsAvailable && (
                            <>
                                <TouchableOpacity
                                    style={styles.secondaryButton}
                                    onPress={() => void unlockWithBiometrics()}
                                    disabled={biometricLoading}
                                >
                                    <Text style={styles.secondaryButtonText}>
                                        {biometricLoading
                                            ? 'Waiting for biometrics…'
                                            : 'Use biometrics'}
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.resetButton}
                                    onPress={() =>
                                        void unlockWithBiometrics(true)
                                    }
                                    disabled={biometricLoading}
                                >
                                    <Text style={styles.resetButtonText}>
                                        Forgot PIN? Reset with biometrics
                                    </Text>
                                </TouchableOpacity>
                            </>
                        )}

                        {!!message && phase !== 'error' && (
                            <Text style={styles.message}>{message}</Text>
                        )}

                        <Text style={styles.securityNote}>
                            This app lock protects access to the app. It does
                            not encrypt the local invoice database.
                        </Text>

                        {phase === 'error' && (
                            <TouchableOpacity
                                style={styles.primaryButton}
                                onPress={() => void initialize()}
                            >
                                <Text style={styles.primaryButtonText}>
                                    Retry
                                </Text>
                            </TouchableOpacity>
                        )}
                    </View>
                </KeyboardAvoidingView>
            )}
        </View>
    );

    if (!hasUnlocked) {
        return lockScreen;
    }

    return (
        <AppLockedContext.Provider value={locked}>
            <View style={styles.root}>
                <View
                    style={styles.root}
                    collapsable={false}
                    accessibilityElementsHidden={locked}
                    importantForAccessibility={
                        locked ? 'no-hide-descendants' : 'auto'
                    }
                >
                    {children}
                </View>
                {locked && <View style={styles.overlay}>{lockScreen}</View>}
            </View>
        </AppLockedContext.Provider>
    );
}

const styles = StyleSheet.create({
    overlay: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 100,
        elevation: 100
    },
    root: {
        flex: 1,
        backgroundColor: '#F5F7FA'
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
        backgroundColor: '#F5F7FA'
    },
    card: {
        width: '100%',
        maxWidth: 420,
        padding: 24,
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        elevation: 3
    },
    title: {
        color: '#172554',
        fontSize: 24,
        fontWeight: '700',
        textAlign: 'center'
    },
    body: {
        color: '#64748B',
        fontSize: 15,
        lineHeight: 22,
        textAlign: 'center',
        marginTop: 12
    },
    pinInput: {
        marginTop: 24,
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 10,
        padding: 14,
        fontSize: 22,
        letterSpacing: 10,
        textAlign: 'center',
        color: '#172554'
    },
    primaryButton: {
        backgroundColor: '#1D4ED8',
        padding: 15,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 16
    },
    primaryButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700'
    },
    secondaryButton: {
        borderWidth: 1,
        borderColor: '#1D4ED8',
        padding: 14,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 12
    },
    secondaryButtonText: {
        color: '#1D4ED8',
        fontWeight: '700'
    },
    resetButton: {
        alignItems: 'center',
        padding: 12,
        marginTop: 4
    },
    resetButtonText: {
        color: '#1D4ED8',
        fontSize: 13,
        fontWeight: '600'
    },
    message: {
        color: '#B91C1C',
        textAlign: 'center',
        marginTop: 14
    },
    securityNote: {
        color: '#64748B',
        fontSize: 12,
        lineHeight: 17,
        textAlign: 'center',
        marginTop: 22
    }
});
