import React, { useContext } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { HeaderHeightContext } from '@react-navigation/elements';

// Keeps text inputs above the keyboard on Android and iOS.
// The app runs edge-to-edge on Android (Expo SDK 54 / RN 0.81), where the window is no longer
// resized for the keyboard, so the screen has to make room itself. The offset is the real
// header height (status bar + navigation header) above this screen; 0 when there is no header.
export default function KeyboardScreen({ style, children, extraOffset = 0 }) {
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={headerHeight + extraOffset}>
      {children}
    </KeyboardAvoidingView>
  );
}
