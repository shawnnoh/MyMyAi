// .md 파일을 `export default "문자열"`로 바꿔서 넘기고, 나머지는 Expo 기본 변환기에 맡긴다
const upstream = require(require('expo/metro-config').getDefaultConfig(__dirname).transformer.babelTransformerPath);

module.exports.transform = function transform(props) {
  if (props.filename.endsWith('.md')) {
    return upstream.transform({ ...props, src: `export default ${JSON.stringify(props.src)};` });
  }
  return upstream.transform(props);
};
if (upstream.getCacheKey) module.exports.getCacheKey = upstream.getCacheKey;
