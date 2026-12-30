/* =========================================
   세일즈플래너 — 주소·연결 설정
   Supabase 주소와 publishable 키를 넣으면 실제 서버와 연동되고,
   비워 두면 데모 모드(이 브라우저 안에서만 저장)로 동작합니다.
   ⚠️ service_role / sb_secret_ 키는 절대 여기에 넣지 마세요.

   주소: 개발용 PC(localhost)에서는 같은 폴더 파일을,
         배포 후에는 GitHub Pages 주소를 씁니다. 도메인을 바꾸면 APP / WEB 두 줄만 고치세요.
   ========================================= */
(function () {
  const APP = 'https://ktj8824-stack.github.io/salesplanner-app/';  // CEO 앱 (salesplanner-app 저장소)
  const WEB = 'https://ktj8824-stack.github.io/salesplanner-web/';  // 비서 웹 (salesplanner-web 저장소)
  const isDev = ['localhost', '127.0.0.1', ''].includes(location.hostname) || location.protocol === 'file:';
  const DEV_SECRETARY = WEB;
  const DEV_DRIVER = './driver.html';         // 기사님 배차표 (대표 앱 저장소에 들어 있음)   // 개발 PC의 비서 웹 파일 (분리본에서는 tools/package_split.cjs 가 맞게 바꿔 씀)
  window.CEOP_CONFIG = Object.freeze({
    SUPABASE_URL: 'https://qkofajeyugzfmlibpzxj.supabase.co',   // 세일즈플래너 전용 무료 서버 (서울 · 2026-11-30부터)
    SUPABASE_KEY: 'sb_publishable_4eh2d_s3jh-U2XXA3pCrCA_Wqrfbp3f', // 공개용 키 (sb_publishable_ 만)
    // 토스페이먼츠 결제위젯 클라이언트 키 — 지금은 토스 문서용 공개 테스트 키 (실제 돈 안 나감). 가맹 후 live_gck_... 로 교체
    TOSS_CLIENT_KEY: 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm',
    PAY_URL: APP + 'payment.html',   // 아이폰 앱에서는 사파리로 이 결제 화면을 열어요
    LOGIN_DOMAIN: 'salesplanner.invalid', // 발급 아이디 kim → kim@salesplanner.invalid (스스로 가입 · 카카오/구글 없음)
    APP_URL: isDev ? './index.html' : APP,
    // 본사 웹 서류함 · 구글 드라이브 직접 연결 — 구글 클라우드 'OAuth 클라이언트 ID(웹)'를 만들어 여기에 (공개해도 되는 값 · 비밀번호 아님)
    // 비어 있으면 드라이브 직접 연결 버튼 대신 'G: 드라이브 폴더를 컴퓨터 폴더로 연결' 안내가 보여요
    GOOGLE_CLIENT_ID: '',
    SECRETARY_URL: isDev ? DEV_SECRETARY : WEB,
    DRIVER_URL: isDev ? DEV_DRIVER : APP + 'driver.html',   // 배차 문자에 넣는 기사님 화면 주소
    // 기능 스위치 — 서버가 아직 안 올라간 기능은 꺼 두어 화면에 안 보이게 (스토어 심사: 안 되는 버튼이 없어야 함)
    // 서버 작업(sp-account · sp_join_codes · sp-message-draft) 뒤에 true 로 바꾸면 바로 켜져요
    FEATURES: Object.freeze({
      signup: true,       // 앱: 회사 코드로 시작 · 혼자 쓰기 / 웹: 회사 등록 · 팀원 초대
      aiDraft: true,      // 메시지 초안을 서버 AI로 (끄면 폰 안 기본 초안)
      adMessage: false,   // 광고 메시지 · 광고 수신 동의 칸 (2단계에서)
      callNote: false,    // 통화 녹음 정리 (네이버 클로바 연결 · sp-call-note 서버 올린 뒤 true)
      docSum: false,      // 제안서 · 견적서 AI 요약 (sp-doc-sum 서버 올린 뒤 true) — 꺼져 있어도 파일 요약은 기기 안에서 됨
      payment: false,     // 결제 화면 (11-30 사장님 결정: 첫 스토어 심사 때 숨김 · 무료로 운영)
    }),
  });
})();
