
import React, {
    useCallback,
    useMemo,
    useState
} from 'react';

import { useFocusEffect } from 'expo-router';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    FlatList,
    StyleSheet,
    Alert,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform
} from 'react-native';

import {
    Customer,
    addCustomer,
    getCustomers,
    updateCustomer,
    deleteCustomer
} from '../services/customer.service';

export default function CustomerScreen() {
    const [customers, setCustomers] = useState<Customer[]>([]);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [search, setSearch] = useState('');

    const [editingId, setEditingId] = useState<number | null>(null);

    const [name, setName] = useState('');
    const [gstin, setGstin] = useState('');
    const [phone, setPhone] = useState('');
    const [address, setAddress] = useState('');
    const [stateCode, setStateCode] = useState('');

    const loadCustomers = useCallback(async () => {
        try {
            const result = await getCustomers();

            setCustomers(result);
        } catch (error) {
            console.error('Customer loading error:', error);

            Alert.alert(
                'Error',
                'Unable to load customers.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadCustomers();
        }, [loadCustomers])
    );

    const filteredCustomers = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) {
            return customers;
        }

        return customers.filter(customer =>
            customer.name.toLowerCase().includes(query) ||
            (customer.phone || '').toLowerCase().includes(query) ||
            (customer.gstin || '').toLowerCase().includes(query)
        );
    }, [customers, search]);

    function resetForm() {
        setName('');
        setGstin('');
        setPhone('');
        setAddress('');
        setStateCode('');
        setEditingId(null);
    }

    function startEditing(customer: Customer) {
        if (customer.id === undefined) {
            return;
        }

        setEditingId(customer.id);
        setName(customer.name);
        setGstin(customer.gstin || '');
        setPhone(customer.phone || '');
        setAddress(customer.address || '');
        setStateCode(customer.state_code || '');
    }

    async function handleSave() {
        if (!name.trim()) {
            Alert.alert(
                'Validation',
                'Customer name is required.'
            );
            return;
        }

        const customer: Customer = {
            name: name.trim(),
            gstin: gstin.trim(),
            phone: phone.trim(),
            address: address.trim(),
            state_code: stateCode.trim()
        };

        try {
            setSaving(true);

            if (editingId !== null) {
                await updateCustomer(editingId, customer);

                Alert.alert(
                    'Success',
                    'Customer updated successfully.'
                );
            } else {
                await addCustomer(customer);

                Alert.alert(
                    'Success',
                    'Customer added successfully.'
                );
            }

            resetForm();
            await loadCustomers();

        } catch (error) {
            console.error('Customer save error:', error);

            Alert.alert(
                'Error',
                error instanceof Error
                    ? error.message
                    : 'Unable to save customer.'
            );
        } finally {
            setSaving(false);
        }
    }

    function confirmDelete(customer: Customer) {
        if (customer.id === undefined) {
            return;
        }

        Alert.alert(
            'Delete Customer',
            `Are you sure you want to delete "${customer.name}"?`,
            [
                {
                    text: 'Cancel',
                    style: 'cancel'
                },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteCustomer(customer.id!);

                            Alert.alert(
                                'Success',
                                'Customer deleted successfully.'
                            );

                            if (editingId === customer.id) {
                                resetForm();
                            }

                            await loadCustomers();

                        } catch (error) {
                            Alert.alert(
                                'Cannot Delete',
                                error instanceof Error
                                    ? error.message
                                    : 'Unable to delete customer.'
                            );
                        }

                    }
                }
            ]
        );
    }

    function renderCustomer({ item: customer }: { item: Customer }) {
        return (
            <View style={styles.customerCard}>
                <View style={styles.customerHeader}>
                    <View style={styles.customerInfo}>
                        <Text style={styles.customerName}>
                            {customer.name}
                        </Text>

                        <Text style={styles.customerMeta}>
                            GSTIN: {customer.gstin || 'Unregistered'}
                        </Text>

                        <Text style={styles.customerMeta}>
                            Phone: {customer.phone || '-'}
                        </Text>

                        <Text style={styles.customerMeta}>
                            Address: {customer.address || '-'}
                        </Text>

                        <Text style={styles.customerMeta}>
                            State Code: {customer.state_code || '-'}
                        </Text>
                    </View>

                    <View style={styles.customerActions}>
                        <TouchableOpacity
                            style={styles.editButton}
                            onPress={() => startEditing(customer)}
                        >
                            <Text style={styles.editButtonText}>Edit</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.deleteButton}
                            onPress={() => confirmDelete(customer)}
                        >
                            <Text style={styles.deleteButtonText}>Delete</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    }

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <FlatList
                data={loading ? [] : filteredCustomers}
                keyExtractor={(item, index) =>
                    String(item.id ?? index)
                }
                renderItem={renderCustomer}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.content}
                ListHeaderComponent={
                    <>
                <Text style={styles.screenTitle}>
                    Customer Management
                </Text>

                <Text style={styles.subtitle}>
                    Manage your business customers.
                </Text>

                {/* CUSTOMER FORM */}

                <View style={styles.formCard}>
                    <Text style={styles.sectionTitle}>
                        {editingId !== null
                            ? 'Edit Customer'
                            : 'Add New Customer'}
                    </Text>

                    <Text style={styles.label}>
                        Customer Name *
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter customer name"
                        value={name}
                        onChangeText={setName}
                    />

                    <Text style={styles.label}>
                        GSTIN (Optional)
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter GSTIN if registered"
                        value={gstin}
                        onChangeText={setGstin}
                        autoCapitalize="characters"
                        maxLength={15}
                    />

                    <Text style={styles.label}>
                        Phone Number
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter phone number"
                        value={phone}
                        onChangeText={setPhone}
                        keyboardType="phone-pad"
                    />

                    <Text style={styles.label}>
                        Address
                    </Text>

                    <TextInput
                        style={[
                            styles.input,
                            styles.addressInput
                        ]}
                        placeholder="Enter customer address"
                        value={address}
                        onChangeText={setAddress}
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                    />

                    <Text style={styles.label}>
                        State Code
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Example: 21"
                        value={stateCode}
                        onChangeText={setStateCode}
                        keyboardType="number-pad"
                        maxLength={2}
                    />

                    <TouchableOpacity
                        style={[
                            styles.saveButton,
                            saving && styles.disabledButton
                        ]}
                        onPress={handleSave}
                        disabled={saving}
                    >
                        {saving ? (
                            <ActivityIndicator color="#FFFFFF" />
                        ) : (
                            <Text style={styles.saveButtonText}>
                                {editingId !== null
                                    ? 'Update Customer'
                                    : 'Save Customer'}
                            </Text>
                        )}
                    </TouchableOpacity>

                    {editingId !== null && (
                        <TouchableOpacity
                            style={styles.cancelButton}
                            onPress={resetForm}
                        >
                            <Text style={styles.cancelButtonText}>
                                Cancel Editing
                            </Text>
                        </TouchableOpacity>
                    )}
                </View>

                {/* CUSTOMER LIST */}

                <View style={styles.listHeader}>
                    <Text style={styles.sectionTitle}>
                        Saved Customers ({customers.length})
                    </Text>

                    <TouchableOpacity onPress={() => void loadCustomers()}>
                        <Text style={styles.refreshText}>
                            Refresh
                        </Text>
                    </TouchableOpacity>
                </View>

                <TextInput
                    style={styles.input}
                    placeholder="Search name, phone or GSTIN..."
                    value={search}
                    onChangeText={setSearch}
                />

                    </>
                }
                ListEmptyComponent={
                    loading ? (
                        <ActivityIndicator
                            size="large"
                            color="#2563EB"
                            style={styles.loader}
                        />
                    ) : (
                        <View style={styles.emptyContainer}>
                            <Text style={styles.emptyText}>
                                {search
                                    ? 'No matching customers found.'
                                    : 'No customers added yet.'}
                            </Text>
                        </View>
                    )
                }
            />
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F5F6FA'
    },

    content: {
        padding: 16,
        paddingBottom: 40
    },

    screenTitle: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#172033'
    },

    subtitle: {
        fontSize: 14,
        color: '#777',
        marginTop: 5,
        marginBottom: 20
    },

    formCard: {
        backgroundColor: '#FFFFFF',
        padding: 18,
        borderRadius: 14,
        marginBottom: 25,
        elevation: 2
    },

    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#172033'
    },

    label: {
        fontSize: 14,
        fontWeight: '600',
        color: '#444',
        marginTop: 16,
        marginBottom: 7
    },

    input: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#D8DCE5',
        borderRadius: 9,
        paddingHorizontal: 12,
        paddingVertical: 12,
        fontSize: 14,
        color: '#172033',
        marginTop: 10
    },

    addressInput: {
        minHeight: 85
    },

    saveButton: {
        backgroundColor: '#2563EB',
        padding: 15,
        borderRadius: 9,
        alignItems: 'center',
        marginTop: 25
    },

    saveButtonText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: 'bold'
    },

    disabledButton: {
        opacity: 0.6
    },

    cancelButton: {
        padding: 13,
        alignItems: 'center',
        marginTop: 8
    },

    cancelButtonText: {
        color: '#DC2626',
        fontWeight: '600'
    },

    listHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 5
    },

    refreshText: {
        color: '#2563EB',
        fontWeight: 'bold'
    },

    customerCard: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        borderRadius: 12,
        marginTop: 12,
        elevation: 2
    },

    customerHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 10
    },

    customerInfo: {
        flex: 1
    },

    customerName: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#172033',
        marginBottom: 5
    },

    customerMeta: {
        fontSize: 12,
        color: '#777',
        marginTop: 5
    },

    customerActions: {
        gap: 8
    },

    editButton: {
        backgroundColor: '#DBEAFE',
        paddingVertical: 8,
        paddingHorizontal: 13,
        borderRadius: 7
    },

    editButtonText: {
        color: '#1D4ED8',
        fontWeight: 'bold'
    },

    deleteButton: {
        backgroundColor: '#FEE2E2',
        paddingVertical: 8,
        paddingHorizontal: 13,
        borderRadius: 7
    },

    deleteButtonText: {
        color: '#DC2626',
        fontWeight: 'bold'
    },

    emptyContainer: {
        padding: 30,
        alignItems: 'center'
    },

    emptyText: {
        color: '#777',
        fontSize: 14
    },

    loader: {
        marginTop: 25
    }
});
