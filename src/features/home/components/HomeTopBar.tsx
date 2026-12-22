import React from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { COLORS } from '../../../constants/colors';

interface IconProps {
  size?: number;
  color?: string;
}

function SearchIcon({ size = 16, color = COLORS.mutedText }: IconProps) {
  return (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
      <View
        style={{
          width: size * 0.72,
          height: size * 0.72,
          borderRadius: (size * 0.72) / 2,
          borderWidth: 2,
          borderColor: color,
          marginBottom: 2,
          marginRight: 2,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          right: 0,
          width: size * 0.36,
          height: 2,
          backgroundColor: color,
          transform: [{ rotate: '45deg' }],
          borderRadius: 1,
        }}
      />
    </View>
  );
}

export interface HomeTopBarProps {
  searchQuery: string;
  onSearchChange: (text: string) => void;
}

const PADDING = 12;

export function HomeTopBar({ searchQuery, onSearchChange }: HomeTopBarProps) {
  return (
    <View style={styles.topBar}>
      <View style={styles.searchBar}>
        <SearchIcon size={14} color={COLORS.mutedText} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari barang preloved..."
          placeholderTextColor={COLORS.mutedText}
          accessibilityLabel="Cari produk"
          accessibilityHint="Cari berdasarkan nama produk atau lokasi"
          value={searchQuery}
          onChangeText={onSearchChange}
          returnKeyType="search"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: PADDING,
    paddingVertical: 6,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 2,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    borderRadius: 10,
    paddingHorizontal: 10,
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 13,
    color: COLORS.darkText,
    paddingVertical: 0,
  },
});
