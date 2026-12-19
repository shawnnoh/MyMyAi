const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// src/config/*.md(프롬프트·기본 프로필·도구 설명·앱 기본값)를 문자열로 import한다. 고치기 쉽게 md로 뺐다(2026-12-18 Shawn)
config.transformer.babelTransformerPath = require.resolve('./metro.md-transformer.js');
config.resolver.sourceExts = [...config.resolver.sourceExts, 'md'];

module.exports = config;
