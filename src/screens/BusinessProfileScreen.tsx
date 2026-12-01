
import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

import {
    BusinessSettings,
    getBusinessSettings,
    saveBusinessSettings,
} from '../services/business.service';

const initialForm: BusinessSettings = {
    business_name: '',
    owner_name: '',
    gstin: '',
    address: '',
    state_code: '',
    phone: '',
    email: '',
    bank_name: '',
    account_holder: '',
    account_number: '',
    ifsc_code: '',
    upi_id: '',
    upi_payee_name: '',
    invoice_prefix: 'INV',
};

export default function BusinessProfileScreen() {
    const [form, setForm] = useState<BusinessSettings>(initialForm);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const loadBusinessProfile = useCallback(async () => {
        try {
            const business = await getBusinessSettings();

            if (business) {
                setForm({
                    ...initialForm,
                    ...business,
                });
            }
        } catch (error) {
            Alert.alert(
                'Error',
                error instanceof Error
                    ? error.message
                    : 'Could not load business details.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            void loadBusinessProfile();
        }, 0);

        return () => clearTimeout(timer);
    }, [loadBusinessProfile]);

    function updateField(
        field: keyof BusinessSettings,
        value: string
    ) {
        setForm(previous => ({
            ...previous,
            [field]: value,
            ...(field === 'business_name' &&
                !previous.upi_payee_name?.trim()
                ? { upi_payee_name: value }
                : {}),
        }));
    }

    async function handleSave() {
        if (!form.business_name.trim()) {
            Alert.alert(
                'Required',
                'Please enter your business name.'
            );
            return;
        }

        setSaving(true);

        try {
            await saveBusinessSettings({
                ...form,
                upi_payee_name:
                    form.upi_payee_name?.trim() ||
                    form.business_name.trim(),
            });

            Alert.alert(
                'Success',
                'Business profile saved successfully.'
            );
        } catch (error) {
            Alert.alert(
                'Save failed',
                error instanceof Error
                    ? error.message
                    : 'Could not save business details.'
            );
        } finally {
            setSaving(false);
        }
    }

    function renderField(
        label: string,
        field: keyof BusinessSettings,
        placeholder: string,
        options?: {
            multiline?: boolean;
            keyboardType?: 'default' | 'phone-pad' | 'email-address';
            autoCapitalize?: 'none' | 'characters' | 'words';
        }
    ) {
        const value = form[field];

        return (
            <View style={styles.field}>
                <Text style={styles.label}>{label}</Text>

                <TextInput
                    style={[
                        styles.input,
                        options?.multiline && styles.multiline,
                    ]}
                    value={typeof value === 'string' ? value : ''}
                    onChangeText={text => updateField(field, text)}
                    placeholder={placeholder}
                    placeholderTextColor="#888"
                    multiline={options?.multiline}
                    keyboardType={options?.keyboardType ?? 'default'}
                    autoCapitalize={options?.autoCapitalize ?? 'sentences'}
                />
            </View>
        );
    }

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={styles.loadingText}>
                    Loading business profile...
                </Text>
            </View>
        );
    }

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
        >
            <Text style={styles.heading}>Business Profile</Text>
            <Text style={styles.subtitle}>
                These details will automatically appear on your invoices.
            </Text>

            <Text style={styles.section}>Business Information</Text>

            {renderField('Business Name *', 'business_name', 'Enter business name')}
            {renderField('Owner Name', 'owner_name', 'Enter owner name')}
            {renderField('GSTIN', 'gstin', 'Enter GSTIN', {
                autoCapitalize: 'characters',
            })}
            {renderField('Business Address', 'address', 'Enter full address', {
                multiline: true,
            })}
            {renderField('State Code', 'state_code', 'Example: 21')}
            {renderField('Phone Number', 'phone', 'Enter phone number', {
                keyboardType: 'phone-pad',
            })}
            {renderField('Email', 'email', 'Enter email address', {
                keyboardType: 'email-address',
                autoCapitalize: 'none',
            })}

            <Text style={styles.section}>Bank Details</Text>

            {renderField('Bank Name', 'bank_name', 'Enter bank name')}
            {renderField('Account Holder Name', 'account_holder', 'Enter account holder name')}
            {renderField('Account Number', 'account_number', 'Enter account number', {
                keyboardType: 'phone-pad',
            })}
            {renderField('IFSC Code', 'ifsc_code', 'Example: SBIN0001234', {
                autoCapitalize: 'characters',
            })}

            <Text style={styles.section}>UPI Payment Details</Text>

            {renderField('UPI ID', 'upi_id', 'Example: businessname@upi', {
                autoCapitalize: 'none',
            })}
            {renderField('UPI Payee Name', 'upi_payee_name', 'Enter payment recipient name')}

            <Text style={styles.hint}>
                The UPI details will be used to generate a payment QR code
                on your invoices. The QR code will include the invoice amount.
            </Text>

            <Text style={styles.section}>Invoice Settings</Text>

            {renderField('Invoice Prefix', 'invoice_prefix', 'Example: INV')}

            <TouchableOpacity
                style={[
                    styles.saveButton,
                    saving && styles.disabledButton,
                ]}
                onPress={handleSave}
                disabled={saving}
            >
                {saving ? (
                    <ActivityIndicator color="#ffffff" />
                ) : (
                    <Text style={styles.saveButtonText}>
                        Save Business Profile
                    </Text>
                )}
            </TouchableOpacity>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#f5f6fa',
    },
    content: {
        padding: 20,
        paddingBottom: 40,
    },
    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    loadingText: {
        marginTop: 12,
        color: '#555',
    },
    heading: {
        fontSize: 25,
        fontWeight: 'bold',
        color: '#172554',
    },
    subtitle: {
        color: '#64748b',
        marginTop: 6,
        marginBottom: 20,
        fontSize: 14,
    },
    section: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#1e3a8a',
        marginTop: 20,
        marginBottom: 12,
    },
    field: {
        marginBottom: 14,
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
        color: '#334155',
        marginBottom: 6,
    },
    input: {
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#cbd5e1',
        borderRadius: 9,
        paddingHorizontal: 12,
        paddingVertical: 11,
        fontSize: 15,
        color: '#172554',
    },
    multiline: {
        minHeight: 85,
        textAlignVertical: 'top',
    },
    hint: {
        fontSize: 13,
        color: '#64748b',
        lineHeight: 19,
        marginTop: 2,
    },
    saveButton: {
        backgroundColor: '#2563eb',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 28,
    },
    disabledButton: {
        opacity: 0.6,
    },
    saveButtonText: {
        color: '#ffffff',
        fontWeight: 'bold',
        fontSize: 16,
    },
});
