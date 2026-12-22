
import React, { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';

import {
    View,
    Text,
    TextInput,
    StyleSheet,
    ScrollView,
    BackHandler,
    TouchableOpacity,
    ActivityIndicator,
    Alert
} from 'react-native';

import * as Sharing from 'expo-sharing';

import {
    getInvoices,
    getInvoiceById,
    issueInvoice,
    cancelInvoice
} from '../services/invoice.service';

import {
    generateInvoicePdf
} from '../services/pdf.service';

interface InvoiceSummary {
    id: number;
    invoice_number: string;
    customer_name: string;
    invoice_date: string;
    total_paise: number;
    status: string;
}

interface InvoiceItem {
    id: number;
    product_name: string;
    hsn_sac: string | null;
    quantity: number;
    unit_price_paise: number;
    unit: string | null;
    gst_rate_basis_points: number;
    taxable_amount_paise: number;
    cgst_paise: number;
    sgst_paise: number;
    igst_paise: number;
    total_paise: number;
}

interface InvoiceDetails extends InvoiceSummary {
    customer_gstin: string | null;
    customer_address: string | null;
    customer_phone: string | null;
    customer_state_code: string | null;
    place_of_supply_state_code: string;
    supply_type: string;
    price_includes_gst: number;

    taxable_amount_paise: number;
    cgst_paise: number;
    sgst_paise: number;
    igst_paise: number;

    supplier_bank_name: string | null;
    supplier_account_holder: string | null;
    supplier_account_number: string | null;
    supplier_ifsc_code: string | null;

    items: InvoiceItem[];
}

function formatRupees(paise: number) {
    return `₹${(paise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;
}

function formatDate(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return date.toLocaleDateString('en-IN');
}

export default function InvoiceHistoryScreen() {
    const [invoices, setInvoices] =
        useState<InvoiceSummary[]>([]);

    const [selectedInvoice, setSelectedInvoice] =
        useState<InvoiceDetails | null>(null);

    const [loading, setLoading] = useState(true);
    const [detailsLoading, setDetailsLoading] = useState(false);
    const [pdfLoading, setPdfLoading] = useState(false);
    const [statusLoading, setStatusLoading] = useState(false);
    const [cancellationReason, setCancellationReason] =
        useState('');
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] =
        useState<'ALL' | 'DRAFT' | 'ISSUED' | 'CANCELLED'>('ALL');

    const loadInvoices = useCallback(async () => {
        try {
            const result = await getInvoices();

            setInvoices(result as InvoiceSummary[]);
        } catch (error) {
            console.error('Invoice loading error:', error);

            Alert.alert(
                'Error',
                'Unable to load invoice history.'
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadInvoices();
        }, [loadInvoices])
    );

    // Listen only while this tab is focused.
    useFocusEffect(
        useCallback(() => {
            if (!selectedInvoice) {
                return;
            }

            const subscription = BackHandler.addEventListener(
                'hardwareBackPress',
                () => {
                    setSelectedInvoice(null);
                    return true;
                }
            );

            return () => subscription.remove();
        }, [selectedInvoice])
    );

    async function openInvoice(id: number) {
        try {
            setDetailsLoading(true);
            setCancellationReason('');

            const result = await getInvoiceById(id);

            if (!result) {
                Alert.alert('Error', 'Invoice not found.');
                return;
            }

            setSelectedInvoice(result as InvoiceDetails);
        } catch (error) {
            console.error('Invoice details error:', error);

            Alert.alert(
                'Error',
                'Unable to open invoice details.'
            );
        } finally {
            setDetailsLoading(false);
        }
    }

    async function handleIssueInvoice() {
        if (!selectedInvoice) {
            return;
        }

        Alert.alert(
            'Issue Invoice',
            'Mark this invoice as issued?',
            [
                { text: 'Not Now', style: 'cancel' },
                {
                    text: 'Issue',
                    onPress: async () => {
                        try {
                            setStatusLoading(true);
                            await issueInvoice(selectedInvoice.id);
                            await openInvoice(selectedInvoice.id);
                            await loadInvoices();
                            Alert.alert('Success', 'Invoice issued successfully.');
                        } catch (error) {
                            Alert.alert(
                                'Error',
                                error instanceof Error
                                    ? error.message
                                    : 'Unable to issue invoice.'
                            );
                        } finally {
                            setStatusLoading(false);
                        }
                    }
                }
            ]
        );
    }

    async function handleCancelInvoice() {
        if (!selectedInvoice) {
            return;
        }

        if (!cancellationReason.trim()) {
            Alert.alert('Required', 'Enter a cancellation reason.');
            return;
        }

        Alert.alert(
            'Cancel Invoice',
            'This action cannot be undone.',
            [
                { text: 'Keep Invoice', style: 'cancel' },
                {
                    text: 'Cancel Invoice',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setStatusLoading(true);
                            await cancelInvoice(
                                selectedInvoice.id,
                                cancellationReason
                            );
                            await openInvoice(selectedInvoice.id);
                            await loadInvoices();
                            setCancellationReason('');
                            Alert.alert('Success', 'Invoice cancelled.');
                        } catch (error) {
                            Alert.alert(
                                'Error',
                                error instanceof Error
                                    ? error.message
                                    : 'Unable to cancel invoice.'
                            );
                        } finally {
                            setStatusLoading(false);
                        }
                    }
                }
            ]
        );
    }

    const filteredInvoices = invoices.filter(invoice => {
        const matchesStatus =
            statusFilter === 'ALL' || invoice.status === statusFilter;
        const query = searchText.trim().toLowerCase();
        const matchesSearch =
            !query ||
            invoice.invoice_number.toLowerCase().includes(query) ||
            invoice.customer_name.toLowerCase().includes(query);

        return matchesStatus && matchesSearch;
    });

    async function handleGenerateAndSharePdf() {
        if (!selectedInvoice) {
            return;
        }

        try {
            setPdfLoading(true);

            // Generate PDF.
            const result = await generateInvoicePdf(
                selectedInvoice.id
            );

            if (!result.uri) {
                throw new Error('PDF file was not generated.');
            }

            // Check sharing availability.
            const available = await Sharing.isAvailableAsync();

            if (!available) {
                Alert.alert(
                    'PDF Generated',
                    'PDF created, but sharing is unavailable on this device.'
                );
                return;
            }

            // Share the generated PDF directly.
            await Sharing.shareAsync(result.uri, {
                mimeType: 'application/pdf',
                UTI: 'com.adobe.pdf',
                dialogTitle: 'Share GST Invoice'
            });

        } catch (error) {
            console.error('PDF sharing error:', error);

            Alert.alert(
                'PDF Error',
                error instanceof Error
                    ? error.message
                    : 'Unable to generate or share PDF.'
            );
        } finally {
            setPdfLoading(false);
        }
    }

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator
                    size="large"
                    color="#2563EB"
                />

                <Text style={styles.loadingText}>
                    Loading invoices...
                </Text>
            </View>
        );
    }

    return (
        <View style={styles.container}>

            {selectedInvoice ? (
                <>
                    <View style={styles.header}>
                        <TouchableOpacity
                            onPress={() => setSelectedInvoice(null)}
                            accessibilityRole="button"
                            accessibilityLabel="Back to invoice history"
                        >
                            <Text style={styles.backButton}>
                                ← Back to History
                            </Text>
                        </TouchableOpacity>

                        <Text style={styles.headerTitle}>
                            Invoice Details
                        </Text>
                    </View>

                    <ScrollView
                        contentContainerStyle={styles.content}
                    >
                        <View style={styles.card}>
                            <Text style={styles.invoiceNumber}>
                                {selectedInvoice.invoice_number}
                            </Text>

                            <Text style={styles.label}>
                                Customer
                            </Text>

                            <Text style={styles.value}>
                                {selectedInvoice.customer_name}
                            </Text>

                            <Text style={styles.label}>
                                Date
                            </Text>

                            <Text style={styles.value}>
                                {formatDate(selectedInvoice.invoice_date)}
                            </Text>

                            <Text style={styles.label}>
                                Customer GSTIN
                            </Text>

                            <Text style={styles.value}>
                                {selectedInvoice.customer_gstin || 'Unregistered'}
                            </Text>

                            <Text style={styles.label}>
                                Address
                            </Text>

                            <Text style={styles.value}>
                                {selectedInvoice.customer_address || '-'}
                            </Text>

                            <Text style={styles.label}>
                                Place of Supply
                            </Text>

                            <Text style={styles.value}>
                                {selectedInvoice.place_of_supply_state_code}
                            </Text>

                            <Text style={styles.label}>
                                Supply Type
                            </Text>

                            <Text style={styles.value}>
                                {selectedInvoice.supply_type.replace('_', ' ')}
                            </Text>

                            <Text style={styles.label}>
                                Status
                            </Text>

                            <Text style={styles.status}>
                                {selectedInvoice.status}
                            </Text>
                        </View>

                        <Text style={styles.sectionTitle}>
                            Product Details
                        </Text>

                        {selectedInvoice.items.map(item => (
                            <View
                                key={item.id}
                                style={styles.itemCard}
                            >
                                <Text style={styles.productName}>
                                    {item.product_name}
                                </Text>

                                <Text style={styles.smallText}>
                                    HSN: {item.hsn_sac || '-'}
                                </Text>

                                <Text style={styles.smallText}>
                                    Quantity: {item.quantity} {item.unit}
                                </Text>

                                <Text style={styles.smallText}>
                                    Rate ({selectedInvoice.price_includes_gst ? 'incl.' : 'excl.'} GST): {formatRupees(item.unit_price_paise)}
                                </Text>

                                <Text style={styles.smallText}>
                                    GST: {item.gst_rate_basis_points / 100}%
                                </Text>

                                <Text style={styles.smallText}>
                                    Taxable: {formatRupees(item.taxable_amount_paise)}
                                </Text>

                                <Text style={styles.smallText}>
                                    CGST: {formatRupees(item.cgst_paise)}
                                </Text>

                                <Text style={styles.smallText}>
                                    SGST: {formatRupees(item.sgst_paise)}
                                </Text>

                                <Text style={styles.smallText}>
                                    IGST: {formatRupees(item.igst_paise)}
                                </Text>

                                <Text style={styles.itemTotal}>
                                    Total: {formatRupees(item.total_paise)}
                                </Text>
                            </View>
                        ))}

                        <View style={styles.card}>
                            <Text style={styles.sectionTitle}>
                                Invoice Summary
                            </Text>

                            <View style={styles.summaryRow}>
                                <Text>Taxable Amount</Text>

                                <Text>
                                    {formatRupees(
                                        selectedInvoice.taxable_amount_paise
                                    )}
                                </Text>
                            </View>

                            <View style={styles.summaryRow}>
                                <Text>CGST</Text>

                                <Text>
                                    {formatRupees(
                                        selectedInvoice.cgst_paise
                                    )}
                                </Text>
                            </View>

                            <View style={styles.summaryRow}>
                                <Text>SGST</Text>

                                <Text>
                                    {formatRupees(
                                        selectedInvoice.sgst_paise
                                    )}
                                </Text>
                            </View>

                            <View style={styles.summaryRow}>
                                <Text>IGST</Text>

                                <Text>
                                    {formatRupees(
                                        selectedInvoice.igst_paise
                                    )}
                                </Text>
                            </View>

                            <View style={styles.totalRow}>
                                <Text style={styles.totalLabel}>
                                    Grand Total
                                </Text>

                                <Text style={styles.totalAmount}>
                                    {formatRupees(
                                        selectedInvoice.total_paise
                                    )}
                                </Text>
                            </View>
                        </View>

                        <View style={styles.card}>
                            <Text style={styles.sectionTitle}>
                                Bank Details
                            </Text>

                            <Text style={styles.value}>
                                Bank: {selectedInvoice.supplier_bank_name || '-'}
                            </Text>

                            <Text style={styles.value}>
                                Account Holder: {selectedInvoice.supplier_account_holder || '-'}
                            </Text>

                            <Text style={styles.value}>
                                Account Number: {selectedInvoice.supplier_account_number || '-'}
                            </Text>

                            <Text style={styles.value}>
                                IFSC: {selectedInvoice.supplier_ifsc_code || '-'}
                            </Text>
                        </View>

                        {selectedInvoice.status === 'DRAFT' && (
                            <TouchableOpacity
                                style={styles.issueButton}
                                disabled={statusLoading}
                                onPress={() => {
                                    const draftId = String(selectedInvoice.id);
                                    setSelectedInvoice(null);
                                    router.push({
                                        pathname: '/edit-invoice',
                                        params: { draftId }
                                    });
                                }}
                            >
                                <Text style={styles.pdfButtonText}>
                                    Edit Draft
                                </Text>
                            </TouchableOpacity>
                        )}

                        {selectedInvoice.status === 'DRAFT' && (
                            <TouchableOpacity
                                style={[
                                    styles.issueButton,
                                    statusLoading && styles.disabledButton
                                ]}
                                onPress={handleIssueInvoice}
                                disabled={statusLoading}
                            >
                                {statusLoading ? (
                                    <ActivityIndicator color="#ffffff" />
                                ) : (
                                    <Text style={styles.pdfButtonText}>
                                        Issue Invoice
                                    </Text>
                                )}
                            </TouchableOpacity>
                        )}

                        {selectedInvoice.status === 'ISSUED' && (
                            <View style={styles.card}>
                                <Text style={styles.sectionTitle}>
                                    Cancel Invoice
                                </Text>

                                <TextInput
                                    style={styles.reasonInput}
                                    value={cancellationReason}
                                    onChangeText={setCancellationReason}
                                    placeholder="Cancellation reason"
                                    multiline
                                />

                                <TouchableOpacity
                                    style={[
                                        styles.cancelButton,
                                        statusLoading && styles.disabledButton
                                    ]}
                                    onPress={handleCancelInvoice}
                                    disabled={statusLoading}
                                >
                                    {statusLoading ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.pdfButtonText}>
                                            Cancel Invoice
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        )}

                        <TouchableOpacity
                            style={[
                                styles.pdfButton,
                                pdfLoading && styles.disabledButton
                            ]}
                            onPress={handleGenerateAndSharePdf}
                            disabled={pdfLoading}
                        >
                            {pdfLoading ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Text style={styles.pdfButtonText}>
                                    Generate & Share PDF
                                </Text>
                            )}
                        </TouchableOpacity>

                    </ScrollView>
                </>
            ) : (
                <>
                    <View style={styles.header}>
                        <TouchableOpacity
                            onPress={() => router.navigate('/invoice')}
                            accessibilityRole="button"
                            accessibilityLabel="Back to invoice"
                        >
                            <Text style={styles.backButton}>
                                ← Invoice
                            </Text>
                        </TouchableOpacity>

                        <Text style={styles.headerTitle}>
                            Invoice History
                        </Text>

                        <TouchableOpacity onPress={() => void loadInvoices()}>
                            <Text style={styles.refreshButton}>
                                Refresh
                            </Text>
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        contentContainerStyle={styles.content}
                    >
                        <TextInput
                            style={styles.searchInput}
                            value={searchText}
                            onChangeText={setSearchText}
                            placeholder="Search invoice number or customer"
                            clearButtonMode="while-editing"
                        />

                        <View style={styles.filterRow}>
                            {(['ALL', 'DRAFT', 'ISSUED', 'CANCELLED'] as const).map(
                                status => (
                                    <TouchableOpacity
                                        key={status}
                                        style={[
                                            styles.filterChip,
                                            statusFilter === status &&
                                                styles.filterChipActive
                                        ]}
                                        onPress={() => setStatusFilter(status)}
                                    >
                                        <Text
                                            style={[
                                                styles.filterChipText,
                                                statusFilter === status &&
                                                    styles.filterChipTextActive
                                            ]}
                                        >
                                            {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
                                        </Text>
                                    </TouchableOpacity>
                                )
                            )}
                        </View>

                        {filteredInvoices.length === 0 ? (
                            <View style={styles.emptyContainer}>
                                <Text style={styles.emptyText}>
                                    {invoices.length === 0
                                        ? 'No invoices found. Create your first invoice from the Invoice tab.'
                                        : 'No invoices match this search.'}
                                </Text>
                            </View>
                        ) : (
                            filteredInvoices.map(invoice => (
                                <TouchableOpacity
                                    key={invoice.id}
                                    style={styles.invoiceCard}
                                    onPress={() => openInvoice(invoice.id)}
                                >
                                    <View style={styles.invoiceTop}>
                                        <Text style={styles.invoiceNumber}>
                                            {invoice.invoice_number}
                                        </Text>

                                        <Text
                                            style={[
                                                styles.status,
                                                invoice.status === 'ISSUED'
                                                    ? styles.issued
                                                    : invoice.status === 'CANCELLED'
                                                        ? styles.cancelled
                                                        : styles.draft
                                            ]}
                                        >
                                            {invoice.status}
                                        </Text>
                                    </View>

                                    <Text style={styles.customerName}>
                                        {invoice.customer_name}
                                    </Text>

                                    <Text style={styles.smallText}>
                                        {formatDate(invoice.invoice_date)}
                                    </Text>

                                    <Text style={styles.amount}>
                                        {formatRupees(invoice.total_paise)}
                                    </Text>

                                    <Text style={styles.viewText}>
                                        Tap to view details →
                                    </Text>
                                </TouchableOpacity>
                            ))
                        )}
                    </ScrollView>
                </>
            )}

            {detailsLoading && (
                <View style={styles.loadingOverlay}>
                    <ActivityIndicator
                        size="large"
                        color="#2563EB"
                    />
                </View>
            )}

        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#F5F6FA'
    },

    center: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    },

    loadingText: {
        marginTop: 12,
        color: '#555'
    },

    header: {
        backgroundColor: '#FFFFFF',
        padding: 18,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        elevation: 2
    },

    headerTitle: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#172033'
    },

    backButton: {
        fontSize: 16,
        color: '#2563EB',
        fontWeight: '600'
    },

    refreshButton: {
        color: '#2563EB',
        fontWeight: 'bold'
    },

    content: {
        padding: 16,
        paddingBottom: 40
    },

    searchInput: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#D5D9E2',
        borderRadius: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginBottom: 12,
        color: '#222'
    },

    filterRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 12
    },

    filterChip: {
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 20,
        paddingHorizontal: 12,
        paddingVertical: 8,
        backgroundColor: '#FFFFFF'
    },

    filterChipActive: {
        backgroundColor: '#2563EB',
        borderColor: '#2563EB'
    },

    filterChipText: {
        color: '#475569',
        fontSize: 12,
        fontWeight: '600'
    },

    filterChipTextActive: {
        color: '#FFFFFF'
    },

    invoiceCard: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        borderRadius: 12,
        marginBottom: 12,
        elevation: 2
    },

    invoiceTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center'
    },

    invoiceNumber: {
        fontSize: 17,
        fontWeight: 'bold',
        color: '#172033'
    },

    customerName: {
        fontSize: 15,
        marginTop: 10,
        color: '#333'
    },

    amount: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#15803D',
        marginTop: 8
    },

    status: {
        fontSize: 12,
        fontWeight: 'bold',
        color: '#555',
        marginTop: 5
    },

    draft: {
        color: '#B45309'
    },

    issued: {
        color: '#15803D'
    },

    cancelled: {
        color: '#DC2626'
    },

    viewText: {
        color: '#2563EB',
        fontSize: 13,
        marginTop: 10
    },

    card: {
        backgroundColor: '#FFFFFF',
        padding: 16,
        borderRadius: 12,
        marginBottom: 16,
        elevation: 2
    },

    label: {
        color: '#777',
        fontSize: 12,
        marginTop: 14
    },

    value: {
        color: '#222',
        fontSize: 14,
        marginTop: 4
    },

    sectionTitle: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#172033',
        marginBottom: 12
    },

    itemCard: {
        backgroundColor: '#FFFFFF',
        padding: 15,
        borderRadius: 10,
        marginBottom: 12,
        elevation: 1
    },

    productName: {
        fontSize: 16,
        fontWeight: 'bold',
        color: '#172033',
        marginBottom: 8
    },

    smallText: {
        color: '#666',
        fontSize: 13,
        marginTop: 4
    },

    itemTotal: {
        fontSize: 15,
        fontWeight: 'bold',
        color: '#15803D',
        marginTop: 10
    },

    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginVertical: 7
    },

    totalRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        borderTopWidth: 1,
        borderTopColor: '#DDD',
        paddingTop: 12,
        marginTop: 10
    },

    totalLabel: {
        fontSize: 16,
        fontWeight: 'bold'
    },

    totalAmount: {
        fontSize: 18,
        fontWeight: 'bold',
        color: '#15803D'
    },

    pdfButton: {
        backgroundColor: '#2563EB',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 8
    },

    issueButton: {
        backgroundColor: '#15803D',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center',
        marginBottom: 12
    },

    cancelButton: {
        backgroundColor: '#DC2626',
        padding: 16,
        borderRadius: 10,
        alignItems: 'center',
        marginTop: 12
    },

    reasonInput: {
        borderWidth: 1,
        borderColor: '#CBD5E1',
        borderRadius: 8,
        padding: 12,
        minHeight: 80,
        textAlignVertical: 'top',
        color: '#222'
    },

    disabledButton: {
        opacity: 0.6
    },

    pdfButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: 'bold'
    },

    emptyContainer: {
        padding: 40,
        alignItems: 'center'
    },

    emptyText: {
        fontSize: 15,
        color: '#777'
    },

    loadingOverlay: {
        ...StyleSheet.absoluteFill,
        backgroundColor: 'rgba(255,255,255,0.7)',
        justifyContent: 'center',
        alignItems: 'center'
    }
});
