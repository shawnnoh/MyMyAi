// src/config/*.md를 문자열로 가져온다(metro.md-transformer.js)
declare module '*.md' {
  const text: string;
  export default text;
}
