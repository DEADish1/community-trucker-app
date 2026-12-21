import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppTheme } from '../theme/theme';

interface DeliveryPhotoGalleryProps {
  photos: string[];
  theme: AppTheme;
  onAddPhoto?: () => void;
}

export default function DeliveryPhotoGallery({
  photos,
  theme,
  onAddPhoto,
}: DeliveryPhotoGalleryProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {onAddPhoto && (
        <Pressable
          onPress={onAddPhoto}
          style={[
            styles.addTile,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.primary },
          ]}
        >
          <Text style={[styles.addPlus, { color: theme.primary }]}>+</Text>
          <Text style={[styles.addLabel, { color: theme.primary }]}>
            Add Gate Photo
          </Text>
        </Pressable>
      )}
      {photos.map((uri, idx) => (
        <View
          key={`${uri}-${idx}`}
          style={[styles.photoCard, { borderColor: theme.border }]}
        >
          <Image source={{ uri }} style={styles.image} resizeMode="cover" />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 10,
    paddingVertical: 4,
  },
  addTile: {
    width: 112,
    height: 92,
    borderRadius: 12,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  addPlus: {
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 28,
  },
  addLabel: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  photoCard: {
    width: 140,
    height: 92,
    borderRadius: 12,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
