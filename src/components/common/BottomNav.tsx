import { router } from 'expo-router';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';

export type BottomNavTab = 'Home' | 'Jual' | 'Chat' | 'Profil';

export interface NavIconProps {
  active?: boolean;
}

// Icon Navigasi Home
export function HomeNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryGreen : COLORS.mutedText;
  return (
    <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: 9,
          borderRightWidth: 9,
          borderBottomWidth: 8,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
        }}
      />
      <View
        style={{
          width: 14,
          height: 9,
          backgroundColor: color,
          borderBottomLeftRadius: 2,
          borderBottomRightRadius: 2,
          marginTop: -1,
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        <View
          style={{
            width: 4,
            height: 4.5,
            backgroundColor: COLORS.white,
            borderTopLeftRadius: 1,
            borderTopRightRadius: 1,
          }}
        />
      </View>
    </View>
  );
}

// Icon Navigasi Jual
export function SellNavIcon() {
  return (
    <View style={styles.sellIconContainer}>
      <View style={styles.sellIconHorizontal} />
      <View style={styles.sellIconVertical} />
    </View>
  );
}

// Icon Navigasi Chat
export function ChatNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryGreen : COLORS.mutedText;
  return (
    <View style={{ width: 22, height: 20, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 19,
          height: 14,
          borderRadius: 5,
          borderWidth: 1.8,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 1.5,
          left: 4,
          width: 0,
          height: 0,
          borderLeftWidth: 2.5,
          borderRightWidth: 2.5,
          borderTopWidth: 3.5,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderTopColor: color,
        }}
      />
    </View>
  );
}

// Icon Navigasi Profil
export function ProfileNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryGreen : COLORS.mutedText;
  return (
    <View style={{ width: 20, height: 20, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          borderWidth: 1.8,
          borderColor: color,
        }}
      />
      <View
        style={{
          width: 15,
          height: 7,
          borderTopLeftRadius: 7.5,
          borderTopRightRadius: 7.5,
          borderWidth: 1.8,
          borderBottomWidth: 0,
          borderColor: color,
          marginTop: 1.5,
        }}
      />
    </View>
  );
}

export interface BottomNavProps {
  activeTab: BottomNavTab;
  onTabPress?: (tab: BottomNavTab) => void;
}

export function BottomNav({ activeTab, onTabPress }: BottomNavProps) {
  const insets = useSafeAreaInsets();
  const handlePress = (tab: BottomNavTab) => {
    if (onTabPress) {
      onTabPress(tab);
      return;
    }

    if (tab === activeTab) {
      return;
    }

    if (tab === 'Home') {
      router.replace('/');
      return;
    }

    if (tab === 'Profil') {
      router.push('/profil');
      return;
    }

    if (tab === 'Jual') {
      router.push('/jual');
      return;
    }

    if (tab === 'Chat') {
      router.push('/chat' as never);
      return;
    }

  };

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bottomNav,
        {
          paddingBottom: Math.max(
            Platform.OS === 'ios' ? 18 : 8,
            insets.bottom,
          ),
        },
      ]}
    >
      <TouchableOpacity
        accessibilityRole="tab"
        accessibilityLabel="Home"
        accessibilityState={{ selected: activeTab === 'Home' }}
        style={styles.navItem}
        activeOpacity={0.7}
        onPress={() => handlePress('Home')}
      >
        <HomeNavIcon active={activeTab === 'Home'} />
        <Text style={[styles.navLabel, activeTab === 'Home' && styles.navLabelActive]}>
          Home
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="tab"
        accessibilityLabel="Jual"
        accessibilityState={{ selected: activeTab === 'Jual' }}
        style={styles.navItem}
        activeOpacity={0.8}
        onPress={() => handlePress('Jual')}
      >
        <SellNavIcon />
        <Text style={[styles.navLabel, activeTab === 'Jual' && styles.navLabelActive]}>
          Jual
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="tab"
        accessibilityLabel="Chat"
        accessibilityState={{ selected: activeTab === 'Chat' }}
        style={styles.navItem}
        activeOpacity={0.7}
        onPress={() => handlePress('Chat')}
      >
        <ChatNavIcon active={activeTab === 'Chat'} />
        <Text style={[styles.navLabel, activeTab === 'Chat' && styles.navLabelActive]}>
          Chat
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        accessibilityRole="tab"
        accessibilityLabel="Profil"
        accessibilityState={{ selected: activeTab === 'Profil' }}
        style={styles.navItem}
        activeOpacity={0.7}
        onPress={() => handlePress('Profil')}
      >
        <ProfileNavIcon active={activeTab === 'Profil'} />
        <Text style={[styles.navLabel, activeTab === 'Profil' && styles.navLabelActive]}>
          Profil
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  navLabel: {
    fontSize: 10.5,
    color: COLORS.mutedText,
    marginTop: 3,
    fontWeight: '500',
  },
  navLabelActive: {
    color: COLORS.primaryGreen,
    fontWeight: '700',
  },
  sellIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: COLORS.primaryGreen,
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.3,
        shadowRadius: 2,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  sellIconHorizontal: {
    width: 10,
    height: 2,
    backgroundColor: COLORS.white,
    borderRadius: 1,
  },
  sellIconVertical: {
    position: 'absolute',
    width: 2,
    height: 10,
    backgroundColor: COLORS.white,
    borderRadius: 1,
  },
});

export default BottomNav;
