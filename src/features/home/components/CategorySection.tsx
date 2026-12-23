import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CATEGORIES } from '../../../constants/categories';
import { COLORS } from '../../../constants/colors';

export interface CategorySectionProps {
  selectedCategory: string | null;
  onSelectCategory: (categoryName: string | null) => void;
}

const PADDING = 12;

export function CategorySection({
  selectedCategory,
  onSelectCategory,
}: CategorySectionProps) {
  return (
    <View style={styles.sectionContainer}>
      <Text style={styles.sectionTitle}>Kategori</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryScroll}
      >
        {[
          { id: 'all', name: 'Semua' },
          ...CATEGORIES.map(({ id, name }) => ({ id, name })),
        ].map((cat) => {
          const isAll = cat.id === 'all';
          const categoryName = isAll ? null : cat.name;
          const isSelected = isAll
            ? selectedCategory === null
            : selectedCategory === cat.name;
          return (
            <TouchableOpacity
              key={cat.id}
              style={[
                styles.categoryChip,
                isSelected && styles.categoryChipSelected,
              ]}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={isAll ? 'Semua kategori' : `Kategori ${cat.name}`}
              accessibilityState={{ selected: isSelected }}
              accessibilityHint={
                isSelected && !isAll
                  ? 'Hapus filter kategori'
                  : 'Filter produk berdasarkan kategori'
              }
              onPress={() => {
                onSelectCategory(isSelected ? null : categoryName);
              }}
            >
              <Text
                style={[styles.categoryName, isSelected && styles.categoryNameActive]}
                numberOfLines={1}
              >
                {cat.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionContainer: {
    marginTop: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.darkText,
    paddingHorizontal: PADDING,
    marginBottom: 7,
  },
  categoryScroll: {
    paddingHorizontal: PADDING,
    gap: 8,
    paddingBottom: 4,
  },
  categoryChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryChipSelected: {
    backgroundColor: COLORS.primaryBurgundy,
    borderColor: COLORS.primaryBurgundy,
  },
  categoryName: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.mutedText,
    textAlign: 'center',
  },
  categoryNameActive: {
    color: COLORS.white,
    fontWeight: '700',
  },
});
