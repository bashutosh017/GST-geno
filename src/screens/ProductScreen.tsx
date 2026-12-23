
import React, { useCallback, useMemo, useState } from 'react';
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
    Product,
    addProduct,
    getProducts,
    updateProduct,
    deleteProduct
} from '../services/product.service';

const GST_RATES = [
    0,
    0.1,
    0.25,
    0.5,
    1,
    1.5,
    2,
    2.5,
    3,
    5,
    6,
    7.5,
    18,
    40
];

function formatRupees(paise: number) {
    return `₹${(paise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

export default function ProductScreen() {
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const [search, setSearch] = useState('');

    const [editingId, setEditingId] = useState<number | null>(null);

    const [name, setName] = useState('');
    const [hsn, setHsn] = useState('');
    const [unit, setUnit] = useState('PCS');
    const [price, setPrice] = useState('');
    const [gstRate, setGstRate] = useState(18);

    const loadProducts = useCallback(async (showLoading = false) => {
        try {
            if (showLoading) {
                setLoading(true);
            }

            const result = await getProducts();

            setProducts(result);
        } catch (error) {
            console.error('Product loading error:', error);

            Alert.alert(
                'Error',
                'Unable to load products.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadProducts();
        }, [loadProducts])
    );

    const filteredProducts = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) {
            return products;
        }

        return products.filter(product =>
            product.name.toLowerCase().includes(query) ||
            (product.hsn_sac || '').toLowerCase().includes(query)
        );
    }, [products, search]);

    function resetForm() {
        setName('');
        setHsn('');
        setUnit('PCS');
        setPrice('');
        setGstRate(18);
        setEditingId(null);
    }

    function startEditing(product: Product) {
        if (product.id === undefined) {
            return;
        }

        setEditingId(product.id);
        setName(product.name);
        setHsn(product.hsn_sac || '');
        setUnit(product.unit || 'PCS');
        setPrice((product.price_paise / 100).toFixed(2));
        setGstRate(product.gst_rate_basis_points / 100);
    }

    async function handleSave() {
        if (!name.trim()) {
            Alert.alert('Validation', 'Product name is required.');
            return;
        }

        if (!price.trim()) {
            Alert.alert('Validation', 'Product price is required.');
            return;
        }

        const parsedPrice = Number(price);

        if (
            !Number.isFinite(parsedPrice) ||
            parsedPrice < 0 ||
            !Number.isSafeInteger(Math.round(parsedPrice * 100))
        ) {
            Alert.alert('Validation', 'Enter a valid product price.');
            return;
        }

        if (/^[\d.,\s]*\d/.test(unit.trim())) {
            Alert.alert(
                'Validation',
                'Unit must be a label such as BAG, KG or PCS, not a number. Enter the quantity on the invoice.'
            );
            return;
        }

        const product: Product = {
            name: name.trim(),
            hsn_sac: hsn.trim(),
            unit: unit.trim() || 'PCS',
            price_paise: Math.round(parsedPrice * 100),
            gst_rate_basis_points: gstRate * 100
        };

        try {
            setSaving(true);

            if (editingId !== null) {
                await updateProduct(editingId, product);

                Alert.alert(
                    'Success',
                    'Product updated successfully.'
                );
            } else {
                await addProduct(product);

                Alert.alert(
                    'Success',
                    'Product added successfully.'
                );
            }

            resetForm();
            await loadProducts();

        } catch (error) {
            console.error('Product save error:', error);

            Alert.alert(
                'Error',
                error instanceof Error
                    ? error.message
                    : 'Unable to save product.'
            );
        } finally {
            setSaving(false);
        }
    }

    function confirmDelete(product: Product) {
        if (product.id === undefined) {
            return;
        }

        Alert.alert(
            'Delete Product',
            `Are you sure you want to delete "${product.name}"?`,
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
                            await deleteProduct(product.id!);

                            Alert.alert(
                                'Success',
                                'Product deleted successfully.'
                            );

                            if (editingId === product.id) {
                                resetForm();
                            }

                            await loadProducts();

                        } catch (error) {
                            Alert.alert(
                                'Cannot Delete',
                                error instanceof Error
                                    ? error.message
                                    : 'Unable to delete product.'
                            );
                        }
                    }
                }
            ]
        );
    }

    function renderProduct({ item }: { item: Product }) {
        return (
            <View style={styles.productCard}>
                <View style={styles.productHeader}>
                    <View style={styles.productInfo}>
                        <Text style={styles.productName}>
                            {item.name}
                        </Text>

                        <Text style={styles.productMeta}>
                            HSN/SAC: {item.hsn_sac || '-'}
                        </Text>

                        <Text style={styles.productMeta}>
                            Unit: {item.unit || 'PCS'}
                        </Text>
                    </View>

                    <Text style={styles.productPrice}>
                        {formatRupees(item.price_paise)}
                    </Text>
                </View>

                <View style={styles.productFooter}>
                    <Text style={styles.gstBadge}>
                        GST: {item.gst_rate_basis_points / 100}%
                    </Text>

                    <View style={styles.actionButtons}>
                        <TouchableOpacity
                            style={styles.editButton}
                            onPress={() => startEditing(item)}
                        >
                            <Text style={styles.editButtonText}>
                                Edit
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.deleteButton}
                            onPress={() => confirmDelete(item)}
                        >
                            <Text style={styles.deleteButtonText}>
                                Delete
                            </Text>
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
                data={loading ? [] : filteredProducts}
                keyExtractor={(item, index) =>
                    String(item.id ?? index)
                }
                renderItem={renderProduct}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.content}
                ListHeaderComponent={
                    <>
                <Text style={styles.screenTitle}>
                    Product Management
                </Text>

                <Text style={styles.subtitle}>
                    Manage your business products and prices.
                </Text>

                {/* PRODUCT FORM */}

                <View style={styles.formCard}>
                    <Text style={styles.sectionTitle}>
                        {editingId !== null
                            ? 'Edit Product'
                            : 'Add New Product'}
                    </Text>

                    <Text style={styles.label}>
                        Product Name *
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter product name"
                        value={name}
                        onChangeText={setName}
                    />

                    <Text style={styles.label}>
                        HSN / SAC Code
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter HSN/SAC code"
                        value={hsn}
                        onChangeText={setHsn}
                    />

                    <Text style={styles.label}>
                        Unit
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="PCS, KG, BOX, MTR..."
                        value={unit}
                        onChangeText={setUnit}
                    />

                    <Text style={styles.label}>
                        Product Price (₹, GST inclusive) *
                    </Text>

                    <TextInput
                        style={styles.input}
                        placeholder="Enter price including GST"
                        keyboardType="decimal-pad"
                        value={price}
                        onChangeText={setPrice}
                    />

                    <Text style={styles.label}>
                        GST Rate
                    </Text>

                    <View style={styles.gstOptions}>
                        {(GST_RATES.includes(gstRate)
                            ? GST_RATES
                            // Keep a saved product's older rate selectable.
                            : [...GST_RATES, gstRate].sort((a, b) => a - b)
                        ).map(rate => (
                            <TouchableOpacity
                                key={rate}
                                style={[
                                    styles.gstOption,
                                    gstRate === rate &&
                                        styles.gstOptionSelected
                                ]}
                                onPress={() => setGstRate(rate)}
                            >
                                <Text
                                    style={[
                                        styles.gstOptionText,
                                        gstRate === rate &&
                                            styles.gstOptionTextSelected
                                    ]}
                                >
                                    {rate}%
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>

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
                                    ? 'Update Product'
                                    : 'Save Product'}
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

                {/* PRODUCT LIST */}

                <View style={styles.listHeader}>
                    <Text style={styles.sectionTitle}>
                        Saved Products ({products.length})
                    </Text>

                    <TouchableOpacity onPress={() => void loadProducts(true)}>
                        <Text style={styles.refreshText}>
                            Refresh
                        </Text>
                    </TouchableOpacity>
                </View>

                <TextInput
                    style={styles.input}
                    placeholder="Search product name or HSN..."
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
                                    ? 'No matching products found.'
                                    : 'No products added yet.'}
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

    gstOptions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 9,
        marginTop: 5
    },

    gstOption: {
        paddingVertical: 10,
        paddingHorizontal: 17,
        borderWidth: 1,
        borderColor: '#D8DCE5',
        borderRadius: 8
    },

    gstOptionSelected: {
        backgroundColor: '#2563EB',
        borderColor: '#2563EB'
    },

    gstOptionText: {
        color: '#333',
        fontWeight: '600'
    },

    gstOptionTextSelected: {
        color: '#FFFFFF'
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

    productCard: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        borderRadius: 12,
        marginTop: 12,
        elevation: 2
    },

    productHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: 10
    },

    productInfo: {
        flex: 1
    },

    productName: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#172033'
    },

    productMeta: {
        fontSize: 12,
        color: '#777',
        marginTop: 5
    },

    productPrice: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#15803D'
    },

    productFooter: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 15,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: '#EEEEEE'
    },

    gstBadge: {
        backgroundColor: '#EFF6FF',
        color: '#2563EB',
        paddingVertical: 6,
        paddingHorizontal: 9,
        borderRadius: 6,
        fontSize: 12,
        fontWeight: 'bold'
    },

    actionButtons: {
        flexDirection: 'row',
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
