// expo-camera는 기본으로 Google ML Kit(바코드 스캔, 문서 스캔)을 함께 넣는다.
// 이 앱은 사진 찍기만 쓰고, ML Kit은 사용 통계를 Google로 보낼 수 있어서 둘 다 뺀다(CLAUDE.md: 분석 SDK 금지).
// 바코드는 expo-camera 플러그인의 barcodeScannerEnabled: false로, 문서 스캔은 여기서 gradle 속성으로 끈다.
const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withCameraNoMlkit(config) {
  return withGradleProperties(config, (cfg) => {
    const key = 'expo.camera.document-scanner-enabled';
    cfg.modResults = cfg.modResults.filter((p) => !(p.type === 'property' && p.key === key));
    cfg.modResults.push({ type: 'property', key, value: 'false' });
    return cfg;
  });
};
