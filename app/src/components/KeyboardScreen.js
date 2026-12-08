// Keeps text inputs above the keyboard on Android and iOS.
//
// The app runs edge-to-edge on Android (Expo SDK 54 / RN 0.81): the window is not resized for the
// keyboard, and screens reach down behind the navigation bar. Instead of guessing offsets (header
// height, tab bar, nav bar), each screen measures where its own bottom edge is on screen and pads
// itself by exactly the part the keyboard covers. When the keyboard closes the padding goes back
// to 0 (or to the navigation-bar inset with `safeBottom`, for screens without a tab bar).
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Keyboard, Platform, ScrollView, StatusBar, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SHOW = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
const HIDE = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

// measureInWindow on Android leaves out the status bar, while the keyboard's screenY counts from
// the very top of the screen; this puts a measured y on the keyboard's scale.
const toScreenY = (y) => y + (Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0);

// Top edge of the keyboard on screen, or null while it is closed.
export function useKeyboardTop() {
  const [top, setTop] = useState(null);
  useEffect(() => {
    const onShow = (e) => setTop(e?.endCoordinates?.screenY ?? null);
    const subs = [Keyboard.addListener(SHOW, onShow), Keyboard.addListener(HIDE, () => setTop(null))];
    if (Platform.OS === 'ios') subs.push(Keyboard.addListener('keyboardWillChangeFrame', onShow));
    return () => subs.forEach((s) => s.remove());
  }, []);
  return top;
}

// How much the keyboard covers a view, kept up to date as the view or keyboard moves.
function useKeyboardPad(safeBottom) {
  const insets = useSafeAreaInsets();
  const top = useKeyboardTop();
  const ref = useRef(null);
  const [bottom, setBottom] = useState(null);
  const measure = useCallback(() => {
    ref.current?.measureInWindow?.((x, y, w, h) => {
      if (h) setBottom(toScreenY(y + h));
    });
  }, []);
  useEffect(() => {
    if (top == null) return undefined;
    measure();
    const t = setTimeout(measure, 120); // after the tab bar hides / a modal window settles
    return () => clearTimeout(t);
  }, [top, measure]);
  const open = top != null;
  const pad = open ? (bottom != null ? Math.max(0, Math.round(bottom - top)) : 0) : safeBottom ? insets.bottom : 0;
  return { ref, measure, pad, open, top };
}

export default function KeyboardScreen({ style, children, safeBottom = false }) {
  const { ref, measure, pad } = useKeyboardPad(safeBottom);
  return (
    <View ref={ref} onLayout={measure} style={[{ flex: 1 }, style, { paddingBottom: pad }]}>
      {children}
    </View>
  );
}

// A ScrollView that stays above the keyboard and scrolls the field being typed in into view.
export const KeyboardScrollView = forwardRef(function KeyboardScrollView({ style, safeBottom = false, onScroll, children, ...props }, outerRef) {
  const { ref, measure, pad, open, top } = useKeyboardPad(safeBottom);
  const scroll = useRef(null);
  const offset = useRef(0);
  useImperativeHandle(outerRef, () => scroll.current);

  const ensureVisible = useCallback(() => {
    const input = TextInput.State.currentlyFocusedInput?.();
    if (!input || top == null || !scroll.current) return;
    input.measureInWindow?.((x, y, w, h) => {
      const limit = top - 16; // a little space above the keyboard
      const bottom = toScreenY(y + h);
      if (bottom > limit) scroll.current?.scrollTo({ y: offset.current + (bottom - limit), animated: true });
    });
  }, [top]);

  // When the keyboard opens (and once the padding has been applied).
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(ensureVisible, 180);
    return () => clearTimeout(t);
  }, [open, pad, ensureVisible]);

  return (
    <View ref={ref} onLayout={measure} style={[{ flex: 1 }, style, { paddingBottom: pad }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        {...props}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
          onScroll?.(e);
        }}
        // Tapping into another field while the keyboard is already open.
        onTouchEnd={() => open && setTimeout(ensureVisible, 250)}
      >
        {children}
      </ScrollView>
    </View>
  );
});

// Bottom padding for a bottom sheet in a Modal: the nav-bar inset, but not while the keyboard is up
// (the sheet then sits on the keyboard).
export function useSheetBottom(extra = 16) {
  const insets = useSafeAreaInsets();
  const top = useKeyboardTop();
  return extra + (top == null ? insets.bottom : 0);
}
