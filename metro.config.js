// 지명 표(assets/geo/cities.db)를 앱에 넣으려고 .db 확장자를 자산으로 등록한다
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('db');

module.exports = config;
