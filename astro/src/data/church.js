// 교회 기본 정보 — 여러 화면이 같이 쓴다(한 곳만 고치면 모두 바뀜)
export const CHURCH = {
  name: '노진교회',
  en: 'NOJIN CHURCH',
  denom: '대한예수교장로회 합동',
  presbytery: '시화산노회 남부시찰',
  tel: '070-4355-1598',
  addr: '경기도 화성시 만세구 장안면 화곡로 159-8',
  addrShort: '장안면 화곡로 159-8 (노진리)',
  landmark: '노진초등학교 건너편',
  youtube: 'https://www.youtube.com/@노진교회',
  mapQuery: '경기도 화성시 장안면 화곡로 159-8',
};
CHURCH.naverMap = 'https://map.naver.com/p/search/' + encodeURIComponent(CHURCH.mapQuery);
CHURCH.kakaoMap = 'https://map.kakao.com/?q=' + encodeURIComponent(CHURCH.mapQuery);
CHURCH.mapEmbed = 'https://maps.google.com/maps?q=' + encodeURIComponent(CHURCH.mapQuery) + '&z=16&ie=UTF8&iwloc=&output=embed';
// 처음 오신 분께 권하는 예배(첫 화면·처음 오셨나요 칸이 여기서 읽음)
export const FIRST_VISIT = { name: '주일 낮 예배', time: '오전 11시' };
// note(강해 이름)는 시리즈가 바뀌면 고친다
export const WORSHIP = [
  { day: '주일예배', rows: [['낮 예배', '오전 11:00'], ['오후 예배', '오후 2:00']], first: true },
  { day: '다음세대예배', rows: [['주일 오후', '오후 1:00']], note: '유·초등부 · 중고등부 · 청년부' },
  { day: '수요기도회', rows: [['저녁 예배', '오후 8:00']], note: '에베소서 강해' },
  { day: '새벽기도회', rows: [['주일', '새벽 5:00'], ['화요일 · 금요일', '새벽 5:30']], note: '사사기 강해' },
];
