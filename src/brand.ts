import { L } from './i18n';

// 앱 이름과 슬로건(2026-12-17 Shawn 결정). 이름은 영어 MyMyAI, 한글 마이마이AI. 슬로건은 언어와 상관없이 영어.
// 모듈 상수로 L을 부르면 시작 언어로 굳으니 함수로 둔다.
export const APP_NAME_EN = 'MyMyAI';
export const APP_NAME_KO = '마이마이AI';
export const appName = () => L(APP_NAME_KO, APP_NAME_EN);
export const SLOGAN = 'Free AI in my pocket';
