import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from './theme';
import { L } from '../i18n';

// 앱 안 카메라. 시스템 카메라 앱으로 넘어가면 Android가 메모리를 많이 쓰는 이 앱(모델 수 GB)을 꺼 버려서,
// 돌아왔을 때 모델을 다시 올리고 찍은 사진도 사라졌다. 앱 안에서 찍으면 앱이 계속 화면에 있어서 꺼지지 않는다.

interface Props {
  visible: boolean;
  onClose: () => void;
  onShot: (uri: string) => void;
}

export function CameraModal({ visible, onClose, onShot }: Props) {
  const insets = useSafeAreaInsets();
  const cam = useRef<CameraView>(null);
  const [perm, requestPerm] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const shoot = async () => {
    if (!cam.current || busy) return;
    setBusy(true);
    try {
      // 셔터 소리는 expo-camera가 직접 낸다(기본 켜짐). 사용자 요청으로 끈다(2026-12-16)
      const pic = await cam.current.takePictureAsync({ quality: 1, skipProcessing: false, shutterSound: false });
      if (pic?.uri) onShot(pic.uri);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={s.root}>
        {!perm ? (
          <ActivityIndicator color={C.accent} style={{ flex: 1 }} />
        ) : !perm.granted ? (
          <View style={s.center}>
            <Text style={s.msg}>{L('사진을 찍으려면 카메라 권한이 필요해요. 찍은 사진은 폰 밖으로 나가지 않아요.', 'Camera permission is needed to take photos. Photos you take never leave your phone.')}</Text>
            <Pressable style={s.permBtn} onPress={() => void requestPerm()}>
              <Text style={s.permText}>{perm.canAskAgain ? L('카메라 허용', 'Allow camera') : L('설정에서 허용해 주세요', 'Allow it in Settings')}</Text>
            </Pressable>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={s.close}>{L('닫기', 'Close')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <CameraView
              ref={cam}
              style={StyleSheet.absoluteFill}
              facing={facing}
              mode="picture"
              onCameraReady={() => setReady(true)}
            />
            <View style={[s.top, { paddingTop: insets.top + 10 }]}>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={s.topText}>{L('✕ 닫기', '✕ Close')}</Text>
              </Pressable>
            </View>
            <View style={[s.bottom, { paddingBottom: insets.bottom + 24 }]}>
              <View style={{ width: 64 }} />
              <Pressable style={[s.shutter, (!ready || busy) && { opacity: 0.4 }]} disabled={!ready || busy} onPress={shoot}>
                {busy ? <ActivityIndicator color="#000" /> : <View style={s.shutterInner} />}
              </Pressable>
              <Pressable style={s.flip} onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))} hitSlop={10}>
                <Text style={s.topText}>{L('전환', 'Flip')}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  msg: { color: C.text, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  permBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  permText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  close: { color: C.sub, fontSize: 15 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 18 },
  topText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 30,
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' },
  flip: { width: 64, alignItems: 'center' },
});
