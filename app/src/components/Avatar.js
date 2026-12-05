// A user's round profile picture, or their initials when they have none.
// Pictures are cached on the phone (memory + disk) by URL. The server gives every new picture
// a new file name, so a cached one is never out of date.
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { api, API_URL, getToken } from '../api';
import { GOLD, SERIF } from './BookCover';

const NAVY = '#1f3a5f';
const TEAM = '#b4532a';
const SIZE_PX = 256; // stored size: sharp on any phone at avatar sizes, ~15–30 KB

export function initialsOf(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export default function Avatar({ name, uri, size = 36, team = false, ring = false, style }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.circle, round, team && { backgroundColor: TEAM }, ring && { borderWidth: Math.max(1.5, size / 30), borderColor: GOLD }, style]}>
      {uri && !failed ? (
        <Image
          source={{ uri: `${API_URL}${uri}`, headers: { Authorization: `Bearer ${getToken()}` }, cacheKey: uri }}
          cachePolicy="memory-disk"
          recyclingKey={uri}
          transition={120}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
          onError={() => setFailed(true)}
        />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.38 }]}>{initialsOf(name)}</Text>
      )}
    </View>
  );
}

// Lets the user pick (or take) a photo, crops it to a centred square, shrinks it to
// 256×256 JPEG and uploads it. Returns the new avatar URL, or undefined if cancelled.
export async function chooseAndUploadAvatar({ camera = false } = {}) {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    Alert.alert('Permission needed', 'Allow camera access in your phone settings to take a photo.');
    return undefined;
  }
  const opts = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 };
  let res;
  try {
    res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  } catch {
    // e.g. a tablet or Chromebook without a camera
    Alert.alert(camera ? 'Camera not available' : 'Could not open your photos', camera ? 'Choose a photo from your gallery instead.' : 'Please try again.');
    return undefined;
  }
  if (res.canceled || !res.assets?.[0]) return undefined;
  const a = res.assets[0];

  // Some phones ignore the square crop; crop the centre ourselves so it's always square.
  const side = Math.min(a.width, a.height);
  const actions = [];
  if (a.width !== a.height && side > 0) {
    actions.push({ crop: { originX: Math.floor((a.width - side) / 2), originY: Math.floor((a.height - side) / 2), width: side, height: side } });
  }
  actions.push({ resize: { width: SIZE_PX, height: SIZE_PX } });
  let out = await ImageManipulator.manipulateAsync(a.uri, actions, { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  if (out.base64.length > 180 * 1024) {
    out = await ImageManipulator.manipulateAsync(out.uri, [], { compress: 0.5, format: ImageManipulator.SaveFormat.JPEG, base64: true });
  }
  const r = await api('/avatars', { method: 'POST', body: { data: out.base64 } });
  return r.avatar;
}

export async function removeAvatar() {
  await api('/avatars', { method: 'DELETE' });
  return null;
}

const styles = StyleSheet.create({
  circle: { backgroundColor: NAVY, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { color: GOLD, fontWeight: '800', fontFamily: SERIF },
});
