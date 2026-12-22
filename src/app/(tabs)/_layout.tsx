import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs } from 'expo-router';

export default function TabLayout() {
    return (
        <Tabs
            screenOptions={{
                headerShown: false,
                tabBarActiveTintColor: '#1D4ED8',
                tabBarInactiveTintColor: '#64748B',
                tabBarLabelStyle: { fontSize: 11 },
                tabBarShowLabel: true,
                tabBarLabelPosition: 'below-icon'
            }}
        >
            <Tabs.Screen
                name="invoice"
                options={{
                    title: 'Invoice',
                    tabBarIcon: ({ focused, size }) => (
                        <MaterialIcons
                            name="receipt-long"
                            color={focused ? '#1D4ED8' : '#64748B'}
                            size={size}
                        />
                    )
                }}
            />
            <Tabs.Screen
                name="history"
                options={{
                    title: 'History',
                    tabBarIcon: ({ focused, size }) => (
                        <MaterialIcons
                            name="history"
                            color={focused ? '#1D4ED8' : '#64748B'}
                            size={size}
                        />
                    )
                }}
            />
            <Tabs.Screen
                name="customers"
                options={{
                    title: 'Customers',
                    tabBarIcon: ({ focused, size }) => (
                        <MaterialIcons
                            name="groups"
                            color={focused ? '#1D4ED8' : '#64748B'}
                            size={size}
                        />
                    )
                }}
            />
            <Tabs.Screen
                name="products"
                options={{
                    title: 'Products',
                    tabBarIcon: ({ focused, size }) => (
                        <MaterialIcons
                            name="inventory-2"
                            color={focused ? '#1D4ED8' : '#64748B'}
                            size={size}
                        />
                    )
                }}
            />
            <Tabs.Screen
                name="business"
                options={{
                    title: 'Business',
                    tabBarIcon: ({ focused, size }) => (
                        <MaterialIcons
                            name="storefront"
                            color={focused ? '#1D4ED8' : '#64748B'}
                            size={size}
                        />
                    )
                }}
            />
        </Tabs>
    );
}
