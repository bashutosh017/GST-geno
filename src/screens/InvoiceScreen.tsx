
import React, { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAppLocked } from '../components/AppLock';

import {
    View,
    Text,
    TextInput,
    StyleSheet,
    ScrollView,
    FlatList,
    Modal,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
    AppState
} from 'react-native';

import {
    getCustomers,
    Customer
} from '../services/customer.service';

import {
    getProducts,
    Product
} from '../services/product.service';

import {
    getBusinessSettings
} from '../services/business.service';

import {
    createInvoice,
    getInvoiceById
} from '../services/invoice.service';

import {
    calculateGST,
    getGSTINStateCode,
    normalizeStateCode,
    SupplyType
} from '../utils/gst';

interface InvoiceItem {
    product_id: number;
    product_name: string;
    hsn_sac?: string;
    quantity: number;
    unit_price_paise: number;
    gst_rate_basis_points: number;
}

function getLocalDate() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
}

function isValidInvoiceDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

function customerState(customer: Customer) {
    return (
        normalizeStateCode(customer.state_code) ||
        getGSTINStateCode(customer.gstin) ||
        ''
    );
}

export default function InvoiceScreen() {
    // Set only on the /edit-invoice route.
    const params = useLocalSearchParams<{ draftId?: string }>();
    const draftId = params.draftId ? Number(params.draftId) : undefined;
    const [draftNumber, setDraftNumber] = useState('');
    const appLocked = useAppLocked();

    const [customers, setCustomers] = useState<Customer[]>([]);
    const [products, setProducts] = useState<Product[]>([]);

    const [loading, setLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [customerPickerVisible, setCustomerPickerVisible] = useState(false);
    const [productPickerVisible, setProductPickerVisible] = useState(false);
    const [customerSearch, setCustomerSearch] = useState('');
    const [productSearch, setProductSearch] = useState('');

    const [customerId, setCustomerId] = useState<number | null>(null);

    const [today, setToday] = useState(getLocalDate);
    const [dateOverride, setInvoiceDate] = useState<string | null>(null);
    const invoiceDate = dateOverride ?? today;

    const [placeOverride, setPlaceOfSupply] = useState<string | null>(null);
    const [supplierState, setSupplierState] = useState('');

    const [invoiceItems, setInvoiceItems] =
        useState<InvoiceItem[]>([]);

    const [quantityInputs, setQuantityInputs] = useState<
        Record<number, string>
    >({});

    const loadData = useCallback(async () => {
        try {
            const [
                savedCustomers,
                savedProducts,
                business
            ] = await Promise.all([
                getCustomers(),
                getProducts(),
                getBusinessSettings()
            ]);

            setToday(getLocalDate());
            setCustomers(savedCustomers);
            setProducts(savedProducts);
            setSupplierState(
                normalizeStateCode(business?.state_code) || ''
            );
        } catch (error) {
            console.error('Invoice data loading failed:', error);

            Alert.alert(
                'Error',
                'Unable to load invoice data.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadData();
        }, [loadData])
    );

    useEffect(() => {
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') {
                setToday(getLocalDate());
            }
        });

        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (draftId === undefined) {
            return;
        }

        async function loadDraft(id: number) {
            try {
                const draft = await getInvoiceById(id);

                if (!draft || draft.status !== 'DRAFT') {
                    throw new Error('Only draft invoices can be edited.');
                }

                const items = draft.items.map(item => ({
                    product_id: item.product_id!,
                    product_name: item.product_name,
                    hsn_sac: item.hsn_sac ?? undefined,
                    quantity: item.quantity,
                    unit_price_paise: item.unit_price_paise,
                    gst_rate_basis_points: item.gst_rate_basis_points
                }));

                setDraftNumber(draft.invoice_number);
                setCustomerId(draft.customer_id);
                setInvoiceDate(draft.invoice_date);
                setPlaceOfSupply(draft.place_of_supply_state_code);
                setInvoiceItems(items);
                setQuantityInputs(Object.fromEntries(
                    items.map(item => [item.product_id, String(item.quantity)])
                ));
            } catch (error) {
                Alert.alert(
                    'Error',
                    error instanceof Error
                        ? error.message
                        : 'Unable to open the draft.'
                );
                router.back();
            }
        }

        void loadDraft(draftId);
    }, [draftId]);

    // Read the latest catalogue values so that edits and deletions apply.
    const selectedCustomer =
        customers.find(customer => customer.id === customerId) ?? null;
    const placeOfSupply = placeOverride ??
        (selectedCustomer ? customerState(selectedCustomer) : '');
    const currentItems = invoiceItems.flatMap(item => {
        const product = products.find(entry => entry.id === item.product_id);

        return product
            ? [{
                ...item,
                product_name: product.name,
                hsn_sac: product.hsn_sac,
                unit_price_paise: product.price_paise,
                gst_rate_basis_points: product.gst_rate_basis_points
            }]
            : [];
    });
    const deletedItems = invoiceItems.filter(
        item => !products.some(entry => entry.id === item.product_id)
    );

    const filteredCustomers = customers.filter(customer =>
        customer.name.toLowerCase().includes(customerSearch.trim().toLowerCase()) ||
        (customer.gstin || '').toLowerCase().includes(customerSearch.trim().toLowerCase())
    );
    const filteredProducts = products.filter(product =>
        product.name.toLowerCase().includes(productSearch.trim().toLowerCase()) ||
        (product.hsn_sac || '').toLowerCase().includes(productSearch.trim().toLowerCase())
    );

    const supplyType: SupplyType | null =
        normalizeStateCode(supplierState) &&
        normalizeStateCode(placeOfSupply)
            ? normalizeStateCode(supplierState) ===
                normalizeStateCode(placeOfSupply)
                ? 'INTRA_STATE'
                : 'INTER_STATE'
            : null;

    // Automatically populate Place of Supply when a customer is selected.
    function selectCustomer(customer: Customer) {
        setCustomerId(customer.id ?? null);
        setPlaceOfSupply(null);

        if (!customerState(customer)) {
            Alert.alert(
                'State Code Required',
                'This customer does not have a saved state code. Please enter the Place of Supply manually.'
            );
        }
    }

    function addProductToInvoice(product: Product) {
        const productId = product.id;

        if (productId === undefined) {
            Alert.alert('Error', 'Invalid product ID.');
            return;
        }

        const existing = invoiceItems.find(
            item => item.product_id === productId
        );

        if (existing) {
            const updatedQuantity = existing.quantity + 1;

            setInvoiceItems(previous =>
                previous.map(item =>
                    item.product_id === productId
                        ? {
                            ...item,
                            quantity: updatedQuantity
                        }
                        : item
                )
            );

            setQuantityInputs(previous => ({
                ...previous,
                [productId]: String(updatedQuantity)
            }));

            return;
        }

        const newItem: InvoiceItem = {
            product_id: productId,
            product_name: product.name,
            hsn_sac: product.hsn_sac,
            quantity: 1,
            unit_price_paise: product.price_paise,
            gst_rate_basis_points:
                product.gst_rate_basis_points
        };

        setInvoiceItems(previous => [
            ...previous,
            newItem
        ]);

        setQuantityInputs(previous => ({
            ...previous,
            [productId]: '1'
        }));
    }

    function updateQuantity(
        productId: number,
        value: string
    ) {
        // Allow only numbers and one decimal point.
        if (!/^\d*\.?\d*$/.test(value)) {
            return;
        }

        setQuantityInputs(previous => ({
            ...previous,
            [productId]: value
        }));

        const quantity =
            value.trim() === '' || value === '.'
                ? 0
                : Number(value);

        setInvoiceItems(previous =>
            previous.map(item =>
                item.product_id === productId
                    ? {
                        ...item,
                        quantity: Number.isFinite(quantity)
                            ? quantity
                            : 0
                    }
                    : item
            )
        );
    }

    function removeProduct(productId: number) {
        setInvoiceItems(previous =>
            previous.filter(
                item => item.product_id !== productId
            )
        );

        setQuantityInputs(previous => {
            const updated = { ...previous };
            delete updated[productId];
            return updated;
        });
    }

    const calculatedItems = currentItems.map(item => {
        if (
            !supplyType ||
            !Number.isFinite(item.quantity) ||
            item.quantity <= 0
        ) {
            return {
                ...item,
                calculation: null
            };
        }

        try {
            return {
                ...item,
                calculation: calculateGST(
                    item.quantity,
                    item.unit_price_paise,
                    item.gst_rate_basis_points,
                    supplyType
                )
            };
        } catch (error) {
            console.error(
                'GST calculation failed:',
                error
            );

            return {
                ...item,
                calculation: null
            };
        }
    });

    const totals = calculatedItems.reduce(
        (result, item) => {
            if (!item.calculation) {
                return result;
            }

            return {
                taxable: result.taxable +
                    item.calculation.taxableAmountPaise,

                cgst: result.cgst +
                    item.calculation.cgstPaise,

                sgst: result.sgst +
                    item.calculation.sgstPaise,

                igst: result.igst +
                    item.calculation.igstPaise,

                total: result.total +
                    item.calculation.totalAmountPaise
            };
        },
        {
            taxable: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            total: 0
        }
    );

    function formatRupees(paise: number) {
        return `₹${(paise / 100).toFixed(2)}`;
    }

    async function handleContinue() {
        if (isSaving) {
            return;
        }

        if (!selectedCustomer) {
            Alert.alert(
                'Customer Required',
                'Please select a customer.'
            );
            return;
        }

        if (!invoiceDate.trim()) {
            Alert.alert(
                'Invoice Date Required',
                'Please enter the invoice date.'
            );
            return;
        }

        const datePattern = /^\d{4}-\d{2}-\d{2}$/;

        if (!datePattern.test(invoiceDate.trim()) ||
            !isValidInvoiceDate(invoiceDate.trim())) {
            Alert.alert(
                'Invalid Invoice Date',
                'Use the format YYYY-MM-DD, for example 2026-11-28.'
            );
            return;
        }

        if (!supplierState.trim()) {
            Alert.alert(
                'Business State Required',
                'Please save your business state code first.'
            );
            return;
        }

        if (!placeOfSupply.trim() || !supplyType) {
            Alert.alert(
                'Place of Supply Required',
                'Please enter the Place of Supply state code.'
            );
            return;
        }

        if (!normalizeStateCode(placeOfSupply)) {
            Alert.alert(
                'Invalid State Code',
                'Enter a valid GST state code, such as 21.'
            );
            return;
        }

        if (!currentItems.length) {
            Alert.alert(
                'Products Required',
                'Please add at least one product.'
            );
            return;
        }

        const invalidQuantity = currentItems.some(item => {
            const input = quantityInputs[item.product_id];

            return (
                input === undefined ||
                input.trim() === '' ||
                input === '.' ||
                !Number.isFinite(Number(input)) ||
                Number(input) <= 0 ||
                !Number.isFinite(item.quantity) ||
                item.quantity <= 0
            );
        });

        if (invalidQuantity) {
            Alert.alert(
                'Invalid Quantity',
                'Please enter a valid quantity greater than zero for every product.'
            );
            return;
        }

        const hasInvalidCalculation = calculatedItems.some(
            item => item.calculation === null
        );

        if (hasInvalidCalculation) {
            Alert.alert(
                'GST Calculation Error',
                'Unable to calculate GST. Please check the product price, GST rate and Place of Supply.'
            );
            return;
        }

        setIsSaving(true);

        try {
            const result = await createInvoice({
                customer: selectedCustomer,
                invoice_date: invoiceDate.trim(),
                place_of_supply_state_code:
                    normalizeStateCode(placeOfSupply)!,
                supply_type: supplyType,
                items: currentItems
            }, draftId);

            Alert.alert(
                'Invoice Saved Successfully',
                `Invoice Number: ${result.invoiceNumber}\n\n` +
                `Status: DRAFT\n` +
                `Total: ${formatRupees(totals.total)}`
            );

            if (draftId !== undefined) {
                router.back();
                return;
            }

            setInvoiceItems([]);
            setQuantityInputs({});
            setCustomerId(null);
            setPlaceOfSupply(null);
            setInvoiceDate(null);

        } catch (error) {
            console.error(
                'Invoice creation failed:',
                error
            );

            Alert.alert(
                'Invoice Error',
                error instanceof Error
                    ? error.message
                    : 'Unable to save invoice.'
            );

        } finally {
            setIsSaving(false);
        }
    }

    if (loading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator
                    size="large"
                    color="#1D4ED8"
                />

                <Text style={styles.loadingText}>
                    Loading invoice data...
                </Text>
            </View>
        );
    }

    return (
        <>
        <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
        >
            {draftId !== undefined && (
                <TouchableOpacity onPress={() => router.back()}>
                    <Text style={styles.pickerClose}>← Back without saving</Text>
                </TouchableOpacity>
            )}

            <Text style={styles.title}>
                {draftId === undefined
                    ? 'Create Invoice'
                    : `Edit ${draftNumber}`}
            </Text>

            <Text style={styles.subtitle}>
                Prepare your GST invoice
            </Text>

            {(!supplierState ||
                customers.length === 0 ||
                products.length === 0) && (
                <View style={styles.setupCard}>
                    <Text style={styles.setupTitle}>
                        Complete your setup
                    </Text>

                    <Text style={styles.setupText}>
                        {!supplierState
                            ? 'Add your business state code before creating an invoice.'
                            : customers.length === 0
                                ? 'Add at least one customer before creating an invoice.'
                                : 'Add at least one product to the catalogue.'}
                    </Text>

                    <TouchableOpacity
                        style={styles.setupButton}
                        onPress={() =>
                            router.push(
                                !supplierState
                                    ? '/business'
                                    : customers.length === 0
                                        ? '/customers'
                                        : '/products'
                            )
                        }
                    >
                        <Text style={styles.setupButtonText}>
                            Go to setup →
                        </Text>
                    </TouchableOpacity>
                </View>
            )}

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                    Invoice Details
                </Text>

                <Text style={styles.label}>
                    Invoice Date (YYYY-MM-DD)
                </Text>

                <TextInput
                    style={styles.input}
                    value={invoiceDate}
                    onChangeText={setInvoiceDate}
                    placeholder="YYYY-MM-DD"
                />

                <Text style={styles.label}>
                    Business State Code
                </Text>

                <Text style={styles.readOnlyField}>
                    {supplierState || 'Not configured'}
                </Text>

                <Text style={styles.label}>
                    Place of Supply State Code
                </Text>

                <TextInput
                    style={styles.input}
                    value={placeOfSupply}
                    onChangeText={setPlaceOfSupply}
                    placeholder="Example: 21"
                    keyboardType="number-pad"
                />

                <Text style={styles.label}>
                    Supply Type
                </Text>

                <Text style={styles.supplyType}>
                    {supplyType
                        ? supplyType === 'INTRA_STATE'
                            ? 'Intra-State (CGST + SGST)'
                            : 'Inter-State (IGST)'
                        : 'Enter Place of Supply to determine'}
                </Text>
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                    Select Customer
                </Text>

                {selectedCustomer ? (
                    <View style={styles.customerCard}>
                        <Text style={styles.customerName}>
                            {selectedCustomer.name}
                        </Text>

                        <Text style={styles.detail}>
                            GSTIN: {selectedCustomer.gstin || 'Not provided'}
                        </Text>

                        <Text style={styles.detail}>
                            State Code: {selectedCustomer.state_code || 'Not provided'}
                        </Text>
                    </View>
                ) : customers.length === 0 ? (
                    <Text style={styles.emptyText}>
                        No saved customers. Add a customer first.
                    </Text>
                ) : (
                    <Text style={styles.emptyText}>
                        Choose a customer to add it to this invoice.
                    </Text>
                )}

                <TouchableOpacity
                    style={styles.pickerButton}
                    onPress={() => setCustomerPickerVisible(true)}
                    disabled={customers.length === 0}
                >
                    <Text style={styles.pickerButtonText}>
                        {selectedCustomer ? 'Change Customer' : 'Choose Customer'}
                    </Text>
                </TouchableOpacity>
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                    Product Catalogue ({products.length})
                </Text>

                {products.length === 0 ? (
                    <Text style={styles.emptyText}>
                        No products available.
                    </Text>
                ) : (
                    <TouchableOpacity
                        style={styles.pickerButton}
                        onPress={() => setProductPickerVisible(true)}
                    >
                        <Text style={styles.pickerButtonText}>
                            Browse Products
                        </Text>
                    </TouchableOpacity>
                )}
            </View>

            <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                    Invoice Items ({currentItems.length})
                </Text>

                {deletedItems.length > 0 && (
                    <Text style={styles.warningText}>
                        Deleted from your catalogue and left off this invoice:{' '}
                        {deletedItems.map(item => item.product_name).join(', ')}
                    </Text>
                )}

                {currentItems.length === 0 ? (
                    <Text style={styles.emptyText}>
                        No products selected yet.
                    </Text>
                ) : (
                    calculatedItems.map(item => (
                        <View
                            key={item.product_id}
                            style={styles.invoiceItem}
                        >
                            <Text style={styles.customerName}>
                                {item.product_name}
                            </Text>

                            <Text style={styles.detail}>
                                Unit Price (incl. GST): {formatRupees(item.unit_price_paise)}
                            </Text>

                            <Text style={styles.detail}>
                                GST Rate: {item.gst_rate_basis_points / 100}%
                            </Text>

                            <Text style={styles.label}>
                                Quantity
                            </Text>

                            <TextInput
                                style={styles.quantityInput}
                                value={
                                    quantityInputs[item.product_id] ??
                                    String(item.quantity)
                                }
                                keyboardType="decimal-pad"
                                onChangeText={value =>
                                    updateQuantity(
                                        item.product_id,
                                        value
                                    )
                                }
                                placeholder="Enter quantity"
                            />

                            {item.calculation ? (
                                <View style={styles.calculationDetails}>
                                    <Text style={styles.detail}>
                                        Taxable Amount: {
                                            formatRupees(
                                                item.calculation.taxableAmountPaise
                                            )
                                        }
                                    </Text>

                                    {supplyType === 'INTRA_STATE' ? (
                                        <>
                                            <Text style={styles.detail}>
                                                CGST: {
                                                    formatRupees(
                                                        item.calculation.cgstPaise
                                                    )
                                                }
                                            </Text>

                                            <Text style={styles.detail}>
                                                SGST: {
                                                    formatRupees(
                                                        item.calculation.sgstPaise
                                                    )
                                                }
                                            </Text>
                                        </>
                                    ) : (
                                        <Text style={styles.detail}>
                                            IGST: {
                                                formatRupees(
                                                    item.calculation.igstPaise
                                                )
                                            }
                                        </Text>
                                    )}

                                    <Text style={styles.itemTotal}>
                                        Item Total: {
                                            formatRupees(
                                                item.calculation.totalAmountPaise
                                            )
                                        }
                                    </Text>
                                </View>
                            ) : (
                                <Text style={styles.warningText}>
                                    {!supplyType
                                        ? 'Select a customer with a state code or enter the Place of Supply manually.'
                                        : item.quantity <= 0
                                            ? 'Enter a quantity greater than zero.'
                                            : 'Unable to calculate GST. Check the product price and GST rate.'}
                                </Text>
                            )}

                            <TouchableOpacity
                                style={styles.removeButton}
                                onPress={() =>
                                    removeProduct(item.product_id)
                                }
                            >
                                <Text style={styles.removeButtonText}>
                                    Remove Product
                                </Text>
                            </TouchableOpacity>
                        </View>
                    ))
                )}
            </View>

            <View style={styles.summary}>
                <Text style={styles.sectionTitle}>
                    Invoice Summary
                </Text>

                <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>
                        Taxable Amount
                    </Text>

                    <Text style={styles.summaryValue}>
                        {formatRupees(totals.taxable)}
                    </Text>
                </View>

                {supplyType === 'INTRA_STATE' ? (
                    <>
                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>
                                CGST
                            </Text>

                            <Text style={styles.summaryValue}>
                                {formatRupees(totals.cgst)}
                            </Text>
                        </View>

                        <View style={styles.summaryRow}>
                            <Text style={styles.summaryLabel}>
                                SGST
                            </Text>

                            <Text style={styles.summaryValue}>
                                {formatRupees(totals.sgst)}
                            </Text>
                        </View>
                    </>
                ) : supplyType === 'INTER_STATE' ? (
                    <View style={styles.summaryRow}>
                        <Text style={styles.summaryLabel}>
                            IGST
                        </Text>

                        <Text style={styles.summaryValue}>
                            {formatRupees(totals.igst)}
                        </Text>
                    </View>
                ) : null}

                <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>
                        Grand Total
                    </Text>

                    <Text style={styles.totalValue}>
                        {formatRupees(totals.total)}
                    </Text>
                </View>
            </View>

            <TouchableOpacity
                style={[
                    styles.button,
                    isSaving && styles.disabledButton
                ]}
                onPress={handleContinue}
                disabled={isSaving}
            >
                {isSaving ? (
                    <ActivityIndicator color="#FFFFFF" />
                ) : (
                    <Text style={styles.buttonText}>
                        {draftId === undefined ? 'Save Invoice' : 'Save Changes'}
                    </Text>
                )}
            </TouchableOpacity>
        </ScrollView>
        <Modal
            visible={customerPickerVisible && !appLocked}
            animationType="slide"
            onRequestClose={() => setCustomerPickerVisible(false)}
        >
            <View style={styles.pickerModal}>
                <View style={styles.pickerHeader}>
                    <Text style={styles.pickerTitle}>Choose Customer</Text>
                    <TouchableOpacity
                        onPress={() => setCustomerPickerVisible(false)}
                    >
                        <Text style={styles.pickerClose}>Close</Text>
                    </TouchableOpacity>
                </View>

                <TextInput
                    style={styles.input}
                    value={customerSearch}
                    onChangeText={setCustomerSearch}
                    placeholder="Search name or GSTIN"
                    autoCapitalize="none"
                />

                <FlatList
                    data={filteredCustomers}
                    keyExtractor={(item, index) =>
                        String(item.id ?? index)
                    }
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.pickerList}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>
                            No matching customers found.
                        </Text>
                    }
                    renderItem={({ item: customer }) => (
                        <TouchableOpacity
                            style={styles.pickerOption}
                            onPress={() => {
                                selectCustomer(customer);
                                setCustomerPickerVisible(false);
                                setCustomerSearch('');
                            }}
                        >
                            <Text style={styles.customerName}>
                                {customer.name}
                            </Text>
                            <Text style={styles.detail}>
                                GSTIN: {customer.gstin || 'Not provided'}
                            </Text>
                            <Text style={styles.detail}>
                                State Code: {customer.state_code || 'Not provided'}
                            </Text>
                        </TouchableOpacity>
                    )}
                />
            </View>
        </Modal>

        <Modal
            visible={productPickerVisible && !appLocked}
            animationType="slide"
            onRequestClose={() => setProductPickerVisible(false)}
        >
            <View style={styles.pickerModal}>
                <View style={styles.pickerHeader}>
                    <Text style={styles.pickerTitle}>Add Products</Text>
                    <TouchableOpacity
                        onPress={() => {
                            setProductPickerVisible(false);
                            setProductSearch('');
                        }}
                    >
                        <Text style={styles.pickerClose}>Done</Text>
                    </TouchableOpacity>
                </View>

                <TextInput
                    style={styles.input}
                    value={productSearch}
                    onChangeText={setProductSearch}
                    placeholder="Search product name or HSN/SAC"
                    autoCapitalize="none"
                />

                <FlatList
                    data={filteredProducts}
                    keyExtractor={(item, index) =>
                        String(item.id ?? index)
                    }
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.pickerList}
                    ListEmptyComponent={
                        <Text style={styles.emptyText}>
                            No matching products found.
                        </Text>
                    }
                    renderItem={({ item: product }) => (
                        <View style={styles.productCard}>
                            <View style={styles.productInfo}>
                                <Text style={styles.customerName}>
                                    {product.name}
                                </Text>
                                <Text style={styles.detail}>
                                    Price (incl. GST): {formatRupees(product.price_paise)}
                                </Text>
                                <Text style={styles.detail}>
                                    GST: {product.gst_rate_basis_points / 100}%
                                </Text>
                            </View>
                            <TouchableOpacity
                                style={styles.addButton}
                                onPress={() => addProductToInvoice(product)}
                            >
                                <Text style={styles.addButtonText}>+ Add</Text>
                            </TouchableOpacity>
                        </View>
                    )}
                />
            </View>
        </Modal>
        </>
    );
}

const styles = StyleSheet.create({
    container: {
        padding: 20,
        paddingTop: 50,
        paddingBottom: 40,
        backgroundColor: '#F5F7FA'
    },

    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 12
    },

    loadingText: {
        color: '#64748B'
    },

    title: {
        fontSize: 26,
        fontWeight: 'bold',
        color: '#172554'
    },

    subtitle: {
        fontSize: 14,
        color: '#64748B',
        marginTop: 6,
        marginBottom: 25
    },

    setupCard: {
        backgroundColor: '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
        padding: 16,
        borderRadius: 12,
        marginBottom: 20
    },

    setupTitle: {
        color: '#1E3A8A',
        fontSize: 16,
        fontWeight: 'bold',
        marginBottom: 6
    },

    setupText: {
        color: '#334155',
        lineHeight: 20
    },

    setupButton: {
        alignSelf: 'flex-start',
        marginTop: 12,
        backgroundColor: '#1D4ED8',
        borderRadius: 8,
        paddingVertical: 9,
        paddingHorizontal: 12
    },

    setupButtonText: {
        color: '#FFFFFF',
        fontWeight: 'bold'
    },

    pickerButton: {
        backgroundColor: '#1D4ED8',
        borderRadius: 9,
        padding: 13,
        alignItems: 'center',
        marginTop: 12
    },

    pickerButtonText: {
        color: '#FFFFFF',
        fontWeight: '700'
    },

    pickerModal: {
        flex: 1,
        backgroundColor: '#F5F7FA',
        padding: 20,
        paddingTop: 50
    },

    pickerHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12
    },

    pickerTitle: {
        color: '#172554',
        fontSize: 21,
        fontWeight: 'bold'
    },

    pickerClose: {
        color: '#1D4ED8',
        fontWeight: '700',
        padding: 8
    },

    pickerList: {
        paddingBottom: 24,
        paddingTop: 12
    },

    pickerOption: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 10,
        padding: 14,
        marginBottom: 10
    },

    section: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        borderRadius: 12,
        marginBottom: 20
    },

    sectionTitle: {
        fontSize: 19,
        fontWeight: 'bold',
        color: '#172554',
        marginBottom: 15
    },

    label: {
        fontSize: 14,
        fontWeight: '600',
        color: '#334155',
        marginTop: 12,
        marginBottom: 7
    },

    input: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 9,
        padding: 13,
        fontSize: 15
    },

    readOnlyField: {
        padding: 13,
        backgroundColor: '#F1F5F9',
        borderRadius: 9,
        color: '#334155'
    },

    supplyType: {
        color: '#1D4ED8',
        fontWeight: '600',
        marginTop: 5
    },

    customerCard: {
        padding: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 9,
        marginBottom: 10
    },

    selectedCard: {
        borderColor: '#1D4ED8',
        backgroundColor: '#EFF6FF'
    },

    customerName: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#172554'
    },

    detail: {
        fontSize: 13,
        color: '#64748B',
        marginTop: 5
    },

    selectedText: {
        color: '#1D4ED8',
        fontWeight: 'bold',
        marginTop: 8
    },

    productCard: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0'
    },

    productInfo: {
        flex: 1
    },

    addButton: {
        backgroundColor: '#1D4ED8',
        paddingVertical: 10,
        paddingHorizontal: 15,
        borderRadius: 8
    },

    addButtonText: {
        color: '#FFFFFF',
        fontWeight: 'bold'
    },

    invoiceItem: {
        padding: 14,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 9,
        marginBottom: 12
    },

    quantityInput: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 8,
        padding: 10,
        width: 110,
        fontSize: 15
    },

    calculationDetails: {
        marginTop: 12
    },

    itemTotal: {
        fontWeight: 'bold',
        color: '#172554',
        marginTop: 8
    },

    warningText: {
        color: '#B45309',
        marginTop: 10,
        fontSize: 12
    },

    removeButton: {
        alignSelf: 'flex-start',
        marginTop: 12
    },

    removeButtonText: {
        color: '#DC2626',
        fontWeight: '600'
    },

    emptyText: {
        color: '#64748B',
        fontSize: 14
    },

    summary: {
        backgroundColor: '#FFFFFF',
        padding: 18,
        borderRadius: 12,
        marginBottom: 20
    },

    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 12
    },

    summaryLabel: {
        color: '#64748B',
        fontSize: 14
    },

    summaryValue: {
        color: '#334155',
        fontWeight: '600'
    },

    totalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderTopWidth: 1,
        borderTopColor: '#E2E8F0',
        paddingTop: 15,
        marginTop: 5
    },

    totalLabel: {
        fontSize: 17,
        fontWeight: 'bold',
        color: '#172554'
    },

    totalValue: {
        fontSize: 19,
        fontWeight: 'bold',
        color: '#1D4ED8'
    },

    button: {
        backgroundColor: '#1D4ED8',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center'
    },

    disabledButton: {
        opacity: 0.6
    },

    buttonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: 'bold'
    }
});
