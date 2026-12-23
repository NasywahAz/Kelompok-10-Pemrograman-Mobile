import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import {
  Animated,
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { ComponentType } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';

export type BottomNavTab = 'Home' | 'Jual' | 'Chat' | 'Profil';

export interface NavIconProps {
  active?: boolean;
}

const NAV_ITEMS: {
  tab: BottomNavTab;
  Icon: ComponentType<NavIconProps>;
}[] = [
  { tab: 'Home', Icon: HomeNavIcon },
  { tab: 'Jual', Icon: SellNavIcon },
  { tab: 'Chat', Icon: ChatNavIcon },
  { tab: 'Profil', Icon: ProfileNavIcon },
];

let previousActiveIndex = 0;

export function HomeNavIcon({ active }: NavIconProps) {
  return (
    <Text style={[styles.heartIcon, { color: active ? COLORS.primaryBurgundy : COLORS.mutedText }]}>
      ♡
    </Text>
  );
}

export function SellNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryBurgundy : COLORS.mutedText;
  return (
    <View style={styles.cartIcon}>
      <View style={[styles.cartHandle, { backgroundColor: color }]} />
      <View style={[styles.cartStem, { backgroundColor: color }]} />
      <View style={[styles.cartRail, { backgroundColor: color }]} />
      <View style={[styles.cartBasket, { borderColor: color }]} />
      <View style={[styles.cartWheel, styles.cartWheelLeft, { backgroundColor: color }]} />
      <View style={[styles.cartWheel, styles.cartWheelRight, { backgroundColor: color }]} />
    </View>
  );
}

export function ChatNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryBurgundy : COLORS.mutedText;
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

export function ProfileNavIcon({ active }: NavIconProps) {
  const color = active ? COLORS.primaryBurgundy : COLORS.mutedText;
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
  const [navigationWidth, setNavigationWidth] = useState(0);
  const hasMeasuredNavigationRef = useRef(false);
  const [highlightOffset] = useState(() => new Animated.Value(0));
  const activeIndex = NAV_ITEMS.findIndex((item) => item.tab === activeTab);
  const tabWidth = navigationWidth / NAV_ITEMS.length;

  const handleNavigationLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width <= 0) return;

    setNavigationWidth(width);
    if (!hasMeasuredNavigationRef.current) {
      highlightOffset.setValue((previousActiveIndex * width) / NAV_ITEMS.length);
      hasMeasuredNavigationRef.current = true;
    }
  };

  useEffect(() => {
    if (tabWidth <= 0) return;

    const animation = Animated.spring(highlightOffset, {
      toValue: activeIndex * tabWidth,
      stiffness: 420,
      damping: 36,
      mass: 0.8,
      useNativeDriver: true,
    });
    animation.start();
    previousActiveIndex = activeIndex;

    return () => animation.stop();
  }, [activeIndex, highlightOffset, tabWidth]);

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
      style={[styles.navDock, { marginBottom: Math.max(8, insets.bottom) }]}
    >
      <View
        accessibilityRole="tablist"
        onLayout={handleNavigationLayout}
        style={styles.navigation}
      >
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeIndicator,
              {
                width: Math.max(0, tabWidth - 10),
                transform: [{ translateX: highlightOffset }],
              },
            ]}
          />
        )}
        {NAV_ITEMS.map(({ tab, Icon }) => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity
              key={tab}
              accessibilityRole="tab"
              accessibilityLabel={tab}
              accessibilityState={{ selected: isActive }}
              style={styles.navItem}
              activeOpacity={0.75}
              onPress={() => handlePress(tab)}
            >
              <Icon active={isActive} />
              <Text style={[styles.navLabel, isActive && styles.navLabelActive]}>
                {tab}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  navDock: {
    marginHorizontal: 8,
    padding: 7,
    borderRadius: 32,
    backgroundColor: COLORS.primaryBurgundy,
    ...Platform.select({
      ios: {
        shadowColor: COLORS.overlayShadow,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.2,
        shadowRadius: 12,
      },
      android: {
        elevation: 9,
      },
      web: {
        boxShadow: `0 5px 18px ${COLORS.overlayShadow}`,
      } as never,
    }),
  },
  navigation: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    minHeight: 64,
    borderRadius: 999,
    overflow: 'hidden',
  },
  activeIndicator: {
    position: 'absolute',
    top: 5,
    bottom: 5,
    left: 5,
    borderRadius: 24,
    backgroundColor: COLORS.softBurgundy,
  },
  navItem: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    zIndex: 1,
  },
  heartIcon: {
    width: 24,
    height: 26,
    fontSize: 27,
    lineHeight: 28,
    textAlign: 'center',
    fontWeight: '400',
  },
  cartIcon: {
    width: 24,
    height: 24,
  },
  cartHandle: {
    position: 'absolute',
    top: 3,
    left: 1,
    width: 7,
    height: 2,
    borderRadius: 1,
    transform: [{ rotate: '48deg' }],
  },
  cartStem: {
    position: 'absolute',
    top: 4,
    left: 6,
    width: 2,
    height: 6,
    borderRadius: 1,
  },
  cartRail: {
    position: 'absolute',
    top: 8,
    left: 7,
    width: 14,
    height: 2,
    borderRadius: 1,
  },
  cartBasket: {
    position: 'absolute',
    top: 9,
    left: 8,
    width: 12,
    height: 8,
    borderLeftWidth: 1.8,
    borderRightWidth: 1.8,
    borderBottomWidth: 1.8,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  cartWheel: {
    position: 'absolute',
    top: 19,
    width: 3,
    height: 3,
    borderRadius: 2,
  },
  cartWheelLeft: {
    left: 10,
  },
  cartWheelRight: {
    left: 18,
  },
  navLabel: {
    fontSize: 11,
    lineHeight: 14,
    color: COLORS.mutedText,
    marginTop: 1,
    fontWeight: '500',
  },
  navLabelActive: {
    color: COLORS.primaryBurgundy,
    fontWeight: '700',
  },
});

export default BottomNav;
