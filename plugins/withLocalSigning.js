// 로컬 빌드(gradlew assembleRelease)도 EAS와 같은 서명 키로 서명한다.
// 프로젝트 루트의 credentials.json(`eas credentials`에서 받은 것)이 있으면 그 키로, 없으면 지금처럼 디버그 키로.
// 비밀번호는 빌드할 때 credentials.json에서 읽는다(build.gradle에 적지 않음). EAS 클라우드 빌드는 자기 키를 넣으므로 영향 없음.
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING = `
        eas {
            def credFile = rootProject.file('../credentials.json')
            if (credFile.exists()) {
                def ks = new groovy.json.JsonSlurper().parse(credFile).android.keystore
                storeFile rootProject.file('../' + ks.keystorePath)
                storePassword ks.keystorePassword
                keyAlias ks.keyAlias
                keyPassword ks.keyPassword
            }
        }`;

module.exports = function withLocalSigning(config) {
  return withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (!g.includes('eas {')) {
      g = g.replace(/signingConfigs \{\n(\s*)debug \{/, (m) => m.replace('signingConfigs {', 'signingConfigs {' + SIGNING));
      g = g.replace(
        /(release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig rootProject.file('../credentials.json').exists() ? signingConfigs.eas : signingConfigs.debug",
      );
    }
    c.modResults.contents = g;
    return c;
  });
};
