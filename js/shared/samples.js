/* ═══════════════════════════════════════════════════════════════
   세일즈플래너 — 업종별 예시 데이터
   고객이 하나도 없을 때 '예시 넣기'로 넣어 보는 가상 고객 · 기록 · 일정.
   모든 기능(온도 · 다시 연락 · 생일 · 소개 · 계약 후 관리 · 진행 단계 · 주문 · 미수 · 동선 · 마감 보고)이
   한 번에 보이게 짜 두었어요. 예시는 fields.__sample = 1 로 표시하고 한 번에 지울 수 있어요.
   이름 · 전화 · 회사는 모두 가상이에요 (전화 010-0000-xxxx 는 쓰지 않는 번호대).
   ═══════════════════════════════════════════════════════════════ */
const Samples = (() => {
  const ymdLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const addL = (ymd, n) => { const d = new Date(ymd + 'T12:00:00'); d.setDate(d.getDate() + n); return ymdLocal(d); };

  // 개인 고객 이름 (가상)
  const PEOPLE = ['류하나', '남궁진', '표지원', '오태민', '윤보람', '김서준', '이수아', '고은채', '강하준', '박도윤', '정하린', '최민재'];
  // 같은 팀 두 번째 영업사원용 다른 이름 (본사 화면에서 이름이 겹치지 않게)
  const PEOPLE2 = ['한지민', '서도현', '문예린', '백승우', '안소율', '홍재원', '신유나', '권태윤', '임채아', '조시후', '양서윤', '노건우'];
  const CORP2 = ['한라정보', '세움건축', '가람식품', '푸른물산', '대륙통상', '온누리시스템', '새빛전자', '해솔산업', '하늘정밀', '바른유통', '참좋은상사', '든든로지스'];
  const CLINIC2 = ['정윤호 원장 (내과)', '한미래 원장 (소아과)', '왕십리 연합의원', '행당 내과', '금호 정형외과', '옥수 피부과', '마장 이비인후과', '응봉 가정의학과', '성수 365의원', '뚝섬 한의원', '서울숲 안과', '성동 비뇨기과'];
  const PERSONAL_ADDR = ['서울 성동구 왕십리로 50', '서울 성동구 성수일로 77', '서울 광진구 능동로 120', '서울 강남구 테헤란로 152', '서울 송파구 올림픽로 300',
    '서울 마포구 양화로 45', '서울 영등포구 여의대로 24', '경기 수원시 팔달구 덕영대로 924', '서울 서초구 서초대로 398', '서울 용산구 한강대로 92', '서울 중구 세종대로 110', '서울 동작구 상도로 55'];

  // 업종별 설정: 항목 값 · 메모 · 메시지 · 통화 내용
  const SPEC = {
    insurance: {
      f: (i, A) => [{ family: '30대 맞벌이 · 자녀 1' }, { family: '배우자 · 자녀 2', products: '종신', __family: [{ rel: '아내', name: '정은주', has: '실손' }, { rel: '딸', name: '대학 1학년', has: false }] },
        { products: '암', family: '미혼' }, { products: '연금' }, { products: '운전자', coverage: '운전자 · 벌금' }, { products: '실손', coverage: '실손 4세대' },
        { products: '실손', expiry: A(20), __claim: { step: 1, what: '도수 치료 영수증' } }, { family: '신혼부부' }, { family: '자녀 1' }, { products: '정기' }, {}, {}][i],
      memos: ['보험료 월 30만 원 넘으면 부담된다고 함', '딸 올해 대학 입학 — 교육비 걱정 많음', '오전 통화는 잘 안 받음 · 점심 12~1시 편함', '남편과 상의하고 연락 준다고 함', '지인 소개로 암보험 관심'],
      calls: ['설계안 다시 설명 · 특약 줄이고 싶다고', '만기 때 같이 보자고 함', '바빠서 다음 주에 통화하자고'],
      msg: '증권 잘 받으셨나요? 궁금한 점 있으면 편하게 연락 주세요.',
    },
    auto: {
      f: (i, A) => [{ current: '경차 10년' }, { model: '하이브리드 SUV', payment: '할부' }, { model: '세단', payment: '리스' }, { model: '전기 SUV' },
        { model: '하이브리드 SUV', payment: '할부', delivery: A(9), __ship: { 0: A(-10), 1: A(-6) } }, { model: '경형 SUV', payment: '현금' }, { model: '미니밴', current: '미니밴 7년' },
        { model: '세단' }, { current: '수입 세단' }, { model: '전기 세단', payment: '렌트', delivery: A(4), __ship: { 0: A(-20), 1: A(-15), 2: A(-5) } }, { model: 'SUV' }, {}][i],
      memos: ['인감 · 주민등록등본 2부 받음', '할부 금리 비교 중 · 다른 매장 견적 있음', '아이가 둘이라 뒷좌석 넓은 차 원함', '보조금 대상인지 궁금해함', '시승은 주말 오전이 편하다고'],
      calls: ['견적 받아 보고 가족과 상의한대', '출고 일정 다시 알려 달라고', '지금 차 중고 시세 궁금해함'],
      msg: '출고 준비 잘 되고 있어요. 일정 잡히면 바로 알려 드릴게요.',
    },
    finance: {
      f: (i, A) => [{ product: '전세', amountWant: 20000 }, { product: '사업자', amountWant: 5000 }, { product: '담보', amountWant: 30000, docs: '등기부 · 소득증빙' }, { product: '신용', amountWant: 3000 },
        { product: '전세', amountWant: 25000 }, { product: '담보', amountWant: 40000 }, { product: '사업자', maturity: A(30) }, { product: '전세' }, { product: '카드' }, { product: '신용', amountWant: 2000 }, { product: '담보' }, {}][i],
      memos: ['재직증명서 · 원천징수 영수증 준비 중', '금리 0.3%p 차이로 다른 곳과 비교 중', '전세 계약 다음 달 말 — 그 전에 실행 필요', '사업자 3년 차 · 매출 증빙 가능', '갈아타기 상담 원함'],
      calls: ['서류 이번 주 금요일까지 보내 준대', '심사 결과 언제 나오는지 물어봄', '금리 비교표 보내 달라고'],
      msg: '심사 진행 상황 알려 드려요. 추가 서류는 없으니 기다려 주시면 돼요.',
    },
    rental: {
      f: (i, A) => [{ product: '정수기' }, { product: '인터넷 · TV' }, { product: '공기청정기', monthly: 32900 }, { product: '비데' }, { product: '정수기', monthly: 29900 },
        { product: '안마의자', monthly: 59900 }, { product: '정수기', monthly: 29900, contractEnd: A(40) }, { product: '인터넷' }, { product: '정수기' }, { product: '공기청정기', monthly: 32900 }, { product: '휴대폰' }, {}][i],
      memos: ['설치는 평일 저녁 7시 이후만 가능', '기존 렌탈 위약금 얼마인지 확인 필요', '필터 교체 주기 짧은 걸 원함', '이사 예정 — 이전 설치 문의', '가족 3명 · 물 많이 마심'],
      calls: ['설치 1주 써 보니 괜찮대', '약정 끝나면 바꿀 생각 있다고', '요금 할인 카드 물어봄'],
      msg: '설치하고 일주일 됐는데 불편한 점은 없으세요?',
    },
    edu: {
      f: (i, A) => [{ student: '중2', subject: '수학' }, { student: '초6', subject: '영어' }, { student: '고1', subject: '수학' }, { student: '중3', subject: '과학' },
        { student: '중1', subject: '수학' }, { student: '고2', subject: '국어' }, { student: '고1', subject: '수학', renew: A(5) }, { student: '초5', subject: '영어' }, { student: '중2', subject: '영어' }, { student: '고3', subject: '수학' }, { student: '중1' }, {}][i],
      memos: ['내신 대비 원함 · 학원 두 곳 비교 중', '아이가 수업 재미있었다고 함', '형제 할인 문의', '토요일 수업 가능한지 물어봄', '지난 시험 70점 → 목표 85점'],
      calls: ['체험 수업 후 등록 고민 중', '재등록 날짜 확인', '시간표 바꿀 수 있는지 문의'],
      msg: '이번 달 수업 잘 따라오고 있어요. 상담 원하시면 편하게 연락 주세요.',
    },
    interior: {
      f: (i, A) => [{ site: '왕십리 24평' }, { site: '성수동 32평', budget: 4500 }, { site: '옥수동 34평', budget: 6000 }, { site: '송파 25평' },
        { site: '마포 33평', budget: 5200, start: A(2) }, { site: '여의도 40평', budget: 8000 }, { site: '서초 30평' }, { site: '광진 28평' }, { site: '용산 22평' }, { site: '동작 26평', budget: 3500 }, { site: '강남 45평' }, {}][i],
      memos: ['주방 · 욕실만 먼저 하고 싶다고', '입주 전 3주 안에 끝내야 함', '아이 방 수납 많이', '다른 곳 견적 4천 — 비교 중', '반려견 있어 바닥재 고민'],
      calls: ['견적 받아 보고 주말에 결정한대', '시공 날짜 확정 원함', '하자 점검 언제 오는지'],
      msg: '시공 3일 전이라 일정 다시 확인드려요. 엘리베이터 사용 신청 부탁드려요.',
    },
    realty: {
      f: (i, A) => [{ area: '성수', budget: 30000, side: '구하는 분', want: '성수동 전세 3억 투룸' }, { area: '왕십리', budget: 25000, must: '역 도보 10분', side: '구하는 분', want: '성수동 오피스텔 전세' }, { area: '마포', budget: 45000 }, { area: '송파', budget: 60000 },
        { area: '성수', moveIn: A(10) }, { area: '광진', budget: 20000 }, { area: '용산', leaseEnd: A(50) }, { area: '강동' }, { area: '서초', budget: 80000 }, { area: '동작', moveIn: A(30) }, { area: '은평' }, {}][i],
      memos: ['남향 · 3층 이상 원함', '주차 2대 필요', '학군 중요 — 초등학교 가까운 곳', '전세 만기 1월 · 그 전에 이사', '대출 가능 금액 확인 중'],
      calls: ['현장 방문 후 마음에 든다고', '다른 매물도 보고 싶대', '계약금 날짜 확인'],
      msg: '말씀하신 조건에 맞는 매물이 새로 나왔어요. 이번 주 보실 수 있을까요?',
      listings: [['성수동 투룸 전세', 0, 0, 30000, -40], ['왕십리 원룸 월세', 0, 0, 1000, -8], ['마포 쓰리룸 매매', 0, 0, 89000, -15], ['성수동 오피스텔 전세', 0, 0, 24000, -3], ['송파 아파트 전세', 0, 0, 60000, -60]],
    },
    door: {
      f: (i, A) => [{ skin: '건성' }, { skin: '지성', bought: '토너' }, { skin: '복합성' }, { skin: '민감성' }, { skin: '건성', bought: '수분 크림' },
        { bought: '세럼', skin: '복합성' }, { bought: '수분 크림', refill: A(3) }, { skin: '지성' }, { skin: '건성' }, { bought: '선크림' }, { skin: '민감성' }, {}][i],
      memos: ['샘플 써 보고 촉촉하다고 함', '향 없는 제품 원함', '친구 소개로 연락', '계절 바뀌면 건조해짐', '정기 배송 관심'],
      calls: ['샘플 좋았다고 · 본품 고민', '재구매 시기 됐다고 알려 줌', '세트 할인 물어봄'],
      msg: '쓰시는 크림 거의 다 쓰셨을 때예요. 필요하시면 바로 챙겨 드릴게요.',
    },
    // ── 2026-12-08 더한 업종 ──
    usedcar: {
      f: (i, A) => [{ side: '사려는 분', want: '그랜저 2,000만 원 5만 km 이하', payment: '할부' }, { side: '사려는 분', want: '쏘렌토 하이브리드 3천만 원 2021년 이후', payment: '대차(타던 차 넘김)' },
        { side: '팔려는 분', want: 'K5 2019년 6만 km', budget: 1450 }, { side: '사려는 분', want: '경차 800만 원', payment: '현금' }, { side: '사려는 분', want: '카니발 9인승', budget: 3500, insurance: A(40) },
        { side: '사려는 분', want: '아반떼 1,500만', carDoc: '성능점검 ✓ · 이전 ✓ · 보험 ✓', insurance: A(25) }, { side: '사려는 분', want: '그랜저', insurance: A(15) },
        { side: '사려는 분', want: '모닝 · 레이 700만 원' }, { side: '팔려는 분', want: '스포티지 2018년 9만 km', budget: 1300 }, { side: '사려는 분', want: '그랜저 IG 2,200만 원', payment: '할부' },
        { side: '사려는 분', want: '수입 세단 3천만 원' }, {}][i],
      memos: ['아이가 둘이라 뒷좌석 넓은 차 원함', '할부 60개월 · 월 40만 원 안쪽', '타던 차 넘기고 새로 사고 싶다고', '사고 이력 없는 차만', '주말에 실차 보러 오기로'],
      calls: ['그 차 아직 있냐고 물어봄', '가격 조금만 더 맞춰 달라고', '보험 만기 같이 보자고'],
      msg: '찾으시던 조건에 맞는 차가 새로 들어왔어요. 이번 주에 보러 오실래요?',
      listings: [['그랜저 IG 2.5', 2020, 42000, 1950, -36], ['그랜저 HG 3.0', 2016, 120000, 1100, -12], ['쏘렌토 MQ4 하이브리드', 2021, 38000, 2980, -4], ['K5 DL3', 2020, 51000, 1690, -41],
        ['아반떼 CN7', 2021, 29000, 1480, -9], ['모닝 어반', 2020, 33000, 790, -2], ['카니발 KA4 9인승', 2021, 47000, 3390, -18], ['레이', 2019, 61000, 690, -55]],
    },
    presale: {
      f: (i, A) => [{ want: '84타입 5억 이하 10층 이상', budget: 50000 }, { want: '59타입 4억', budget: 40000 }, { want: '84타입 고층', moveIn: A(200) }, { want: '테라스 세대' }, { want: '59타입 3억 8천' },
        { want: '84타입', moveIn: A(55) }, { want: '84A 남향' }, { want: '59타입' }, { want: '84타입 6억' }, { want: '59타입 4억 2천' }, { want: '펜트하우스' }, {}][i],
      memos: ['청약 통장 15년 · 가점 높음', '중도금 대출 가능한지 확인 필요', '아이 학교 때문에 남향 · 고층 원함', '부모님과 같이 보러 오기로', '계약금 10% 준비됨'],
      calls: ['모델하우스 다녀가서 마음에 든다고', '잔여 세대 있는지 물어봄', '중도금 일정 다시 알려 달라고'],
      msg: '말씀하신 조건에 맞는 세대가 남아 있어요. 이번 주 상담 가능하실까요?',
      listings: [['102동 15층 84A', 0, 0, 49500, -20], ['103동 7층 59B', 0, 0, 38900, -50], ['101동 22층 84B', 0, 0, 52000, -6], ['104동 3층 59A', 0, 0, 36500, -70]],
    },
    card: {
      f: (i, A) => [{ product: '신용카드' }, { product: '체크카드' }, { product: '신용카드', useCheck: A(4) }, { product: '자동차 할부' }, { product: '신용카드' }, { product: '보험 연계' },
        { product: '신용카드', useCheck: A(20) }, { product: '체크카드' }, { product: '신용카드' }, { product: '신용카드' }, { product: '체크카드' }, {}][i],
      memos: ['주유 할인 많은 카드 원함', '연회비 없는 걸로', '회사 동료 소개', '이번 달 실적 30만 원 남음', '자동이체 옮기기로'],
      calls: ['카드 잘 받았다고', '실적 기준 다시 물어봄', '가족 카드도 신청하고 싶다고'],
      msg: '카드 잘 받으셨나요? 첫 달 혜택 받으시려면 이번 달 실적만 채워 주시면 돼요.',
    },
    sangjo: {
      f: (i, A) => [{ family: '어머니 80세' }, { product: '2구좌', family: '부모님' }, { product: '1구좌' }, { family: '아버지 75세' }, { product: '1구좌', paidUntil: A(25) },
        { product: '2구좌' }, { product: '1구좌', family: '본인 · 배우자' }, { family: '부모님' }, { product: '1구좌' }, { product: '3구좌' }, {}, {}][i],
      memos: ['형제들과 나눠 내기로 상의 중', '기존 상조 해지 · 이관 문의', '어머님 건강 걱정 많음', '월 납입 부담 적은 걸로', '지인 장례 때 좋았다고 연락'],
      calls: ['가입 서류 잘 받았다고', '납입 끝나면 다른 상품도 보자고', '바빠서 다음 주에 통화하자고'],
      msg: '가입 후 한 달 됐어요. 궁금한 점 있으면 언제든 연락 주세요.',
    },
    fitness: {
      f: (i, A) => [{ goal: '다이어트 8kg' }, { goal: '체형 교정', pass: 'PT 20회' }, { goal: '근력', pass: '3개월' }, { goal: '허리 재활' }, { goal: '바디프로필', pass: 'PT 30회', passEnd: A(8) },
        { pass: '6개월' }, { pass: '1년', passEnd: A(30) }, { goal: '다이어트' }, { goal: '체력' }, { pass: 'PT 10회', passEnd: A(5) }, { goal: '근력' }, {}][i],
      memos: ['퇴근 후 저녁 8시 이후만 가능', '무릎이 안 좋아 하체 조심', '친구랑 같이 등록 원함', '식단 관리 도움 원함', '출장 잦아서 주 2회'],
      calls: ['체험 좋았다고 · 등록 고민', '재등록 할인 물어봄', '요즘 바빠서 못 왔다고'],
      msg: '요즘 못 뵌 것 같아요. 이번 주에 한 번 오셔서 몸 상태 같이 봐요!',
    },
    phone: {
      f: (i, A) => [{ model: '최신 플래그십' }, { model: '보급형', carrier: '알뜰폰' }, { model: '폴더블', carrier: 'SK · 5G' }, { model: '어르신용' }, { model: '아이폰', contractEnd: A(30) },
        { model: '키즈폰' }, { carrier: 'KT', contractEnd: A(50) }, { model: '태블릿' }, { model: '보급형' }, { model: '아이폰' }, { model: '갤럭시' }, {}][i],
      memos: ['가족 결합 할인 원함', '데이터 무제한 필요', '기존 폰 보상 판매 문의', '부모님 폰도 같이', '요금 5만 원 안쪽'],
      calls: ['견적 비교 중이라고', '개통 후 잘 쓰고 있다고', '약정 끝나면 바꿀 생각'],
      msg: '개통하신 지 일주일 됐어요. 쓰시면서 불편한 점은 없으세요?',
    },
    furniture: {
      f: (i, A) => [{ interest: '소파' }, { interest: '침대 · 매트리스', budget: 250 }, { interest: '식탁', moveIn: A(25) }, { interest: '냉장고 · 세탁기', budget: 400 }, { interest: '소파', delivery: A(1) },
        { interest: '서재 가구' }, { interest: '거실장' }, { interest: '아이 침대' }, { interest: '에어컨' }, { interest: '드레스룸', budget: 600 }, { interest: '식탁' }, {}][i],
      memos: ['신혼집 입주 앞두고 한꺼번에', '거실 폭 3.2m · 실측 필요', '반려견 있어 가죽 원함', '배송은 토요일 오전만', '다른 매장 견적 받아 봄'],
      calls: ['견적 받아 보고 주말에 다시 온다고', '배송 시간 확인', '설치 후 만족한다고'],
      msg: '배송 · 설치 2주 지났는데 불편한 점은 없으세요?',
    },
    ad: {
      names: ['다온식품', '바른치과', '하루카페', '모아스포츠', '청담피부과', '정성한의원', '스마일학원', '그린마트', '오늘꽃집', '한빛안경', '라온펜션', '새벽베이커리'],
      f: (i, A) => [{ amount: 300, chance: '10%', channel: '검색 광고' }, { amount: 600, chance: '30%', channel: 'SNS' }, { amount: 1200, chance: '50%', closeBy: A(7), channel: '영상' }, { amount: 900, chance: '70%', closeBy: A(3) },
        { amount: 1500, chance: '90%', renewal: A(20) }, { amount: 800, chance: '90%' }, { amount: 2400, chance: '90%', renewal: A(150) }, { amount: 400, chance: '30%' }, { amount: 200, chance: '10%' }, { amount: 1000, chance: '50%', closeBy: A(14) }, { amount: 300, chance: '30%' }, { amount: 500, chance: '10%' }][i],
      memos: ['지난 대행사 성과 불만', '월 예산 100만 원 안쪽', '리뷰 이벤트 원함', '영상 촬영까지 원스톱', '경쟁 업체 광고 많이 봄'],
      calls: ['제안서 보고 연락 준다고', '한 달 성과 보고 좋았다고', '재계약 조건 묻는 중'],
      msg: '이번 달 광고 성과 정리해서 보내 드려요. 다음 달 방향도 같이 잡아요.',
    },
    staffing: {
      names: ['대한물류', '성일제조', '미래식품', '한성전자', '동서건설', '우리마트', '세진포장', '정우산업', '하나호텔', '서울병원', '동해물산', '나라유통'],
      f: (i, A) => [{ amount: 1200, chance: '10%', headcount: 5 }, { amount: 3000, chance: '30%', headcount: 12 }, { amount: 4800, chance: '50%', closeBy: A(9), headcount: 20 }, { amount: 2000, chance: '70%', closeBy: A(2), headcount: 8 },
        { amount: 6000, chance: '90%', renewal: A(30), headcount: 25 }, { amount: 2500, chance: '90%' }, { amount: 3600, chance: '90%', renewal: A(120) }, { amount: 900, chance: '30%' }, { amount: 700, chance: '10%' }, { amount: 4000, chance: '50%', closeBy: A(18) }, { amount: 1500, chance: '30%' }, { amount: 1000, chance: '10%' }][i],
      memos: ['야간 인력 급구', '이직률 높아서 고민', '단가보다 안정성 중요', '명절 전 단기 인력', '현장 관리자 같이 원함'],
      calls: ['견적 검토 중', '투입 인력 만족한다고', '재계약 단가 조정 원함'],
      msg: '투입 일주일 됐어요. 현장에서 불편한 점 있으면 바로 말씀해 주세요.',
    },
    franchise: {
      names: ['김예비 (성수)', '박창업 (분당)', '이점주 (일산)', '최도전 (수원)', '정시작 (인천)', '한오픈 (강남)', '오가맹 (부천)', '윤사장 (안양)', '서희망 (의정부)', '조새출발 (평택)', '문꿈 (용인)', '남첫가게 (하남)'],
      f: (i, A) => [{ amount: 8000, chance: '10%', area: '성수 역세권' }, { amount: 9000, chance: '30%', area: '분당 정자' }, { amount: 8500, chance: '50%', closeBy: A(10), area: '일산 라페' }, { amount: 9500, chance: '70%', closeBy: A(4) },
        { amount: 8000, chance: '90%', openAt: A(12) }, { amount: 8800, chance: '90%' }, { amount: 9000, chance: '90%' }, { amount: 7500, chance: '30%' }, { amount: 7000, chance: '10%' }, { amount: 8200, chance: '50%', closeBy: A(21) }, { amount: 7800, chance: '30%' }, { amount: 8000, chance: '10%' }][i],
      memos: ['퇴직금으로 창업 준비', '상권 분석 자료 원함', '가족과 같이 운영 예정', '대출 상담 연결 필요', '다른 브랜드와 비교 중'],
      calls: ['설명회 듣고 관심 있다고', '오픈 준비 잘 되고 있다고', '로열티 조건 다시 물어봄'],
      msg: '오픈 한 달 축하드려요! 매출 정리해서 같이 보면서 다음 달 계획 잡아요.',
    },
    b2b: {
      names: ['청운건설', '한결테크', '동아정밀', '미래물산', '새솔푸드', '다온물류', '에이원제약', '빛나래교육', '서진엔지니어링', '누리소프트', '한빛유통', '태평양상사'],
      f: (i, A) => [{ amount: 800, chance: '10%', size: '직원 40명' }, { amount: 1500, chance: '30%', contacts: '김 팀장' },
        { amount: 3200, chance: '50%', closeBy: A(10), contacts: '이재훈 과장 · 박 상무(결정)', __people: [{ name: '박 상무', role: '결정권자', met: false, side: '' }, { name: '이재훈 과장', role: '실무', met: true, side: 'ours' }, { name: '최 팀장', role: '구매', met: true, side: '' }] },
        { amount: 5400, chance: '70%', closeBy: A(3), __people: [{ name: '김 대표', role: '결정권자', met: true, side: 'ours' }] },
        { amount: 2400, chance: '90%', renewal: A(200) }, { amount: 1800, chance: '90%' }, { amount: 1200, chance: '90%', renewal: A(45) },
        { amount: 600, chance: '30%' }, { amount: 900, chance: '10%' }, { amount: 4100, chance: '50%', closeBy: A(20) }, { amount: 700, chance: '30%' }, { amount: 2000, chance: '10%' }][i],
      memos: ['현장 관리를 엑셀로 하고 있어서 불편하다고', '제안서 보냄 · 열어 봄', '예산은 상반기에 확정', '경쟁사 견적도 받아 놨다고 함', '보안 검토 서류 요청'],
      calls: ['담당자 바뀜 · 새 담당자 소개받음', '견적 다시 보내 달라고', '결정은 다음 달 임원 회의에서'],
      msg: '지난번 말씀하신 내용 반영해서 수정 제안서 보내 드려요.',
      meetings: [['박 상무가 예산은 3천 안쪽이면 된다고, 경쟁사 견적도 받아 놨대. 다음 주 목요일까지 수정 제안서 달라고', 52, 3000, ['예산', '경쟁사']],
        ['김 대표 계약 의사 · 계약서 초안 요청', 30, 0, []]],
    },
    equipment: {
      names: ['대성산업', '삼호기계', '경인금속', '한울플라스틱', '동방포장', '신영전자', '우진산업', '대한주물', '세광화학', '명성테크', '일진공업', '태성목재'],
      f: (i, A) => [{ amount: 2000, chance: '10%' }, { amount: 3500, chance: '30%', spec: '컨베이어 1식' }, { amount: 7200, chance: '30%', spec: 'CNC 2대', closeBy: A(12),
        __people: [{ name: '정 공장장', role: '결정권자', met: true, side: '' }, { name: '한 대리', role: '실무', met: true, side: 'ours' }] }, { amount: 5000, chance: '70%', closeBy: A(4), spec: '포장기' },
        { amount: 4200, chance: '90%', delivery: A(1), spec: '레이저 절단기' }, { amount: 2600, chance: '90%' }, { amount: 1800, chance: '90%' },
        { amount: 900, chance: '10%' }, { amount: 1500, chance: '30%' }, { amount: 6000, chance: '50%', closeBy: A(25) }, { amount: 800, chance: '10%' }, { amount: 3000, chance: '30%' }][i],
      memos: ['기존 장비 15년 · 고장 잦음', '설치 공간 실측 필요', '정부 지원 사업으로 구매 검토', '납기가 가장 중요하다고', '데모 장비 보고 싶다고'],
      calls: ['견적 금액 조정 가능한지', '납품 전날 하역 장소 확인', 'A/S 기간 물어봄'],
      msg: '견적 검토하시면서 궁금한 점 있으면 언제든 연락 주세요.',
      meetings: [['정 공장장이 사양은 좋은데 가격이 10% 높대. 다음 주까지 조정안', 45, 6500, ['가격']]],
    },
    food: {
      names: ['성수 한식당', '건대 고깃집', '왕십리 카페', '뚝섬 분식', '성동 급식소', '한양대 앞 국밥', '서울숲 브런치', '행당 중국집', '응봉 치킨', '옥수 김밥', '금호 백반집', '마장 정육식당'],
      items: ['채소 · 육류', '돼지고기', '우유 · 시럽', '떡 · 어묵', '쌀 · 채소', '국밥용 사골', '달걀 · 빵', '밀가루 · 식용유', '닭 · 튀김가루', '김 · 단무지', '쌀 · 반찬류', '소고기'],
      prices: { '양파 (20kg)': 24000, '대파 (1단)': 4500, '삼겹살 (냉장 1kg)': 19800, '달걀 (30구)': 7900 },
      memos: ['사장님 오후 3시 이후 한가함', '경쟁사가 단가 5% 낮게 제안함', '명절 전 물량 2배 필요', '배달 시간 오전 10시 전 원함', '신메뉴에 쓸 재료 샘플 요청'],
    },
    pharma: {
      names: ['김민호 원장 (내과)', '이수진 원장 (정형외과)', '최현우 원장 (이비인후과)', '성수 연세의원', '뚝섬 가정의학과', '강남 피부과', '역삼 소아과', '선릉 한의원', '삼성 내과', '잠실 정형외과', '송파 비뇨기과', '석촌 안과'],
      items: ['소화제 · 위장약', '진통소염제', '항생제', '고혈압약', '수액', '피부 연고', '해열제 시럽', '한방 과립', '당뇨약', '관절 주사', '전립선약', '안약'],
      memos: ['원장님 점심 직후 10분만 가능', '학회 자료 원함', '샘플 반응 좋음 · 처방 늘려 보겠다고', '경쟁 제품 쓰는 중', '간호사실 통해 약속 잡아야 함'],
    },
    liquor: {
      names: ['성수 포차', '한강 펍', '뚝섬 호프', '왕십리 이자카야', '건대 맥주집', '성수 와인바', '서울숲 칵테일바', '행당 막걸리집', '응봉 포차', '옥수 펍', '금호 호프', '마장 이자카야'],
      items: ['소주 · 맥주', '수제 맥주', '생맥주', '사케 · 하이볼', '병맥주', '와인', '위스키', '막걸리', '소주', '수제 맥주', '생맥주', '사케'],
      prices: { '소주 (1박스)': 32000, '생맥주 (20L)': 68000, '수제 맥주 (24병)': 72000 },
      memos: ['주말 매출 많음 · 금요일 오전 납품', '새 브랜드 시음 원함', '경쟁사 냉장고 지원 제안 받음', '사장님 저녁 7시 이후 바쁨', '행사 판촉물 요청'],
    },
  };
  // 직접 만든 업종 → 같은 방식의 대표 업종 예시를 빌려 씀
  const BORROW = { personal: 'insurance', b2b: 'b2b', route: 'food' };
  const BORROW_ID = { goods: 'food' };   // 비슷한 업종 예시를 그대로 빌려 씀

  const ROUTE_ADDR = ['서울 성동구 성수이로 88', '서울 광진구 아차산로 200', '서울 성동구 왕십리로 222', '서울 성동구 뚝섬로 377', '서울 성동구 고산자로 270', '서울 성동구 왕십리로 206',
    '서울 성동구 서울숲길 17', '서울 성동구 행당로 82', '서울 성동구 응봉로 40', '서울 성동구 독서당로 160', '서울 성동구 금호로 110', '서울 성동구 마장로 155'];

  /**
   * 예시 만들기.
   * t: Templates.get(...) 결과, today: 'YYYY-MM-DD', now: Date
   * → { customers: [고객 (id 없음, key 있음)], activities: [{ key, kind, date, body }], schedules: [일정 (briefing.customerKey)] }
   */
  function build(t, today, now, variant) {
    const type = t.type, stages = t.stages, last = stages.length - 1;
    const wi = Math.max(0, stages.indexOf(t.win && stages.includes(t.win) ? t.win : stages[last]));
    const sp = SPEC[t.base || t.id] || SPEC[t.id] || SPEC[BORROW_ID[t.base || t.id]] || SPEC[BORROW[type]];
    const A = n => addL(today, n);
    const st = i => stages[Math.max(0, Math.min(last, i))];
    const customers = [], activities = [], schedules = [];
    const act = (key, kind, ago, body) => activities.push({ key, kind, date: A(ago), body: kind === 'call' ? Object.assign({ at: ['10:20', '14:05', '16:40'][activities.length % 3] }, body) : body });
    const phone = i => '010-0000-' + String((variant ? 2101 : 1101) + i);
    const pool = variant ? PEOPLE2 : PEOPLE;
    const shopName = i => !variant ? sp.names[i] : (t.base || t.id) === 'pharma' ? CLINIC2[i] : type === 'b2b' ? CORP2[i] : sp.names[(i + 6) % 12].replace(/^(\S+)/, m => ({ 성수: '금남', 건대: '자양', 왕십리: '상왕십리', 뚝섬: '송정', 성동: '용답', 한양대: '사근', 서울숲: '성수역', 행당: '하왕', 응봉: '신당', 옥수: '약수', 금호: '청구', 마장: '답십리', 한강: '광나루', 수제: '수제' })[m] || m);

    if (type === 'route') {
      // 거래처: 대부분 정기 거래 · 등급 A/B/C · 주기 · 미수 · 단가 · 주문 기록
      const plan = [[last, -60, 'A', '매주'], [last, -120, 'A', '매주'], [last, -30, 'B', '매주'], [last, -90, 'C', '2주'], [0, -1, 'B', ''], [last, -200, 'A', '2주'],
        [1, -3, 'B', ''], [2, -10, 'B', '매주'], [last, -45, 'C', '한 달'], [last, -80, 'B', '2주'], [0, -5, 'C', ''], [last, -150, 'A', '매주']];
      const lastTouch = [-8, -6, -8, -15, -1, -24, -3, -10, -40, -12, -5, -7];
      plan.forEach(([si, ago, g, cyc], i) => {
        const key = 'k' + i, fields = { __sample: 1, __grade: g, items: sp.items[i] };
        if (cyc) fields.cycle = cyc;
        if (sp.prices && i < 3) fields.__prices = sp.prices;
        if (i === 0) { fields.__ar = [{ d: A(-12), a: 120 }]; fields.unpaid = 120; }
        if (i === 1) { fields.__ar = [{ d: A(-72), a: 180 }]; fields.unpaid = 180; fields.__miss = 2; }
        if (i === 2) { fields.__ar = [{ d: A(-40), a: 45 }]; fields.unpaid = 45; }
        if (i === 3) fields.nextDelivery = A(1);
        if (i === 8) fields.unpaid = 60;
        if (t.base === 'pharma' || t.id === 'pharma') { fields.dept = (shopName(i).match(/\((.+)\)/) || [])[1] || ''; if (i < 3) fields.bestTime = '점심 직후'; if (i === 6) fields.rival = '다른 회사 해열제 시럽'; }
        else fields.owner = ['김 사장님', '박 사장님', '이 점장님', '최 사장님', '영양사님', '정 사장님', '한 점장님', '오 사장님', '윤 사장님', '서 사장님', '조 사장님', '문 사장님'][i];
        customers.push({ key, name: shopName(i), phone: phone(i), stage: st(si), stageAt: A(ago), lastActivityAt: A(lastTouch[i]), fields, birthday: null,
          address: ROUTE_ADDR[i], nextContact: i === 6 ? { date: A(-1), task: '샘플 반응 확인' } : null });
      });
      // 방문 · 주문 기록 (주문이 있는 곳은 주문 금액 · 품목)
      const order = (items, total) => ({ order: { items, total, amount: Math.round(total / 1000) / 10 } });
      for (const [k, ago, body] of [[0, -22, order('삼겹살 5kg · 양파 1망', 123000)], [0, -15, order('삼겹살 5kg', 99000)], [0, -8, { tags: ['만남', '경쟁사 왔다 감'] }],
        [1, -35, order('주력 품목 40박스', 800000)], [1, -28, order('주력 품목 40박스', 800000)], [1, -6, order('주력 품목 20박스', 400000)],
        [2, -8, { tags: ['만남', '신제품 관심'], text: '샘플 요청' }], [3, -27, { tags: ['만남'] }], [3, -20, { tags: ['만남', '재고 많음'] }], [3, -15, { tags: ['못 만남'] }],
        [5, -24, order('정기 주문', 260000)], [7, -10, order('첫 주문', 150000)], [9, -12, order('정기 주문', 210000)], [11, -7, order('정기 주문', 330000)], [8, -40, { tags: ['못 만남'] }]])
        act('k' + k, 'visit', ago, body);
      sp.memos.forEach((m, j) => act('k' + [0, 1, 2, 6, 4][j], 'memo', [-9, -6, -8, -3, -1][j], { text: m }));
      act('k6', 'call', -3, { minutes: 3, result: 'hold', text: '샘플 써 보고 다음 주에 답 준대' });
      act('k0', 'memo', -12, { text: '메시지 보냄', message: { channel: 'sms', ad: false, text: '이번 주 납품 일정 확인드려요.' } });
    } else if (type === 'b2b') {
      // 고객사: 진행 단계마다 금액 · 가능성 · 결정일 → 파이프라인
      const plan = [[0, -21, -21], [1, -5, -5], [2, -5, -1], [3, -8, -2], [wi, -25, -12], [wi, -120, -50], [Math.min(last, wi + 1), -300, -70], [1, -14, -14], [0, -2, -2], [2, -12, -12], [1, -30, -30], [0, -40, -40]];
      const contacts = ['김 팀장', '박 과장', '이재훈 과장', '김 대표', '최 부장', '정 이사', '한 차장', '오 대리', '윤 팀장', '서 부장', '조 과장', '문 상무'];
      plan.forEach(([si, ago, lt], i) => {
        const fields = Object.assign({ __sample: 1, contacts: contacts[i] }, sp.f(i, A));
        if (si >= wi) fields.__winAt = A(ago);
        customers.push({ key: 'k' + i, name: shopName(i), phone: phone(i), stage: st(si), stageAt: A(ago), lastActivityAt: A(lt), fields, birthday: null,
          org: shopName(i), title: contacts[i].split(' ')[1] || '', address: PERSONAL_ADDR[i],
          nextContact: i === 3 ? { date: A(2), task: '계약서 초안 보내기' } : i === 9 ? { date: A(-2), task: '제안서 검토 결과 확인' } : null });
      });
      act('k2', 'memo', -22, { text: '첫 미팅 · 실무 담당', meeting: { text: '첫 미팅 — ' + sp.memos[0], minutes: 40, concerns: [] } });
      act('k2', 'memo', -8, { text: sp.memos[1] });
      for (const [j, [text, minutes, budget, concerns]] of (sp.meetings || []).entries())
        act(j === 0 ? 'k2' : 'k3', 'memo', j === 0 ? -1 : -2, { text: text.slice(0, 40), meeting: { text, minutes, budget: budget || undefined, concerns } });
      sp.memos.slice(2).forEach((m, j) => act('k' + [9, 1, 7][j], 'memo', [-12, -5, -14][j], { text: m }));
      sp.calls.forEach((c, j) => act('k' + [10, 9, 1][j], 'call', [-30, -12, -5][j], { minutes: 5 + j * 3, result: ['hold', 'good', 'good'][j], text: c }));
      act('k4', 'memo', -12, { text: '메시지 보냄', message: { channel: 'sms', ad: false, text: sp.msg } });
    } else {
      // 개인 고객: 새 문의 · 진행 중 · 계약 직후 · 오래된 고객 · 소개 고리 · 생일 · 거절
      const plan = [[0, 0, 0], [1, -1, -1], [2, -45, -45], [2, -9, -9], [wi, -10, -10], [Math.min(last, wi + 1), -40, -23], [last, -400, -70], [1, -3, -3], [0, -2, -2], [wi, -30, -8], [1, -6, -6], [0, -20, -20]];
      const bd = d => '19' + (84 + (d % 12)) + '-' + addL(today, d).slice(5);
      plan.forEach(([si, ago, lt], i) => {
        const fields = Object.assign({ __sample: 1 }, sp.f(i, A));
        if (i === 7 || i === 8) fields.referrer = pool[4];
        if (i === 9) fields.referrer = pool[5];
        if (si >= wi) { fields.__care = { [typeof Templates !== 'undefined' && Templates.toCanon ? Templates.toCanon(t.base || t.id, stages[wi]) : stages[wi]]: A(i === 6 ? -400 : ago) }; fields.__winAt = A(ago); }
        customers.push({ key: 'k' + i, name: pool[i], phone: phone(i), stage: st(si), stageAt: A(ago), lastActivityAt: A(lt), fields,
          birthday: i === 0 ? bd(0) : i === 3 ? bd(3) : i === 6 ? bd(12) : null, address: PERSONAL_ADDR[i],
          nextContact: i === 3 ? { date: A(-2), task: '결정했는지 확인' } : i === 1 ? { date: A(0), task: '상담 날짜 잡기' } : i === 10 ? { date: A(1), task: '다시 전화' } : null });
      });
      sp.memos.forEach((m, j) => act('k' + [1, 3, 3, 2, 7][j], 'memo', [-1, -12, -9, -45, -3][j], { text: m }));
      act('k1', 'call', -1, { minutes: 7, result: 'good', text: sp.calls[0] });
      act('k6', 'call', -70, { minutes: 4, result: 'good', text: sp.calls[1] });
      act('k3', 'call', -9, { minutes: 6, result: 'hold', text: sp.calls[2] });
      act('k10', 'call', -6, { minutes: 0, result: 'noans', text: '안 받음' });
      act('k11', 'call', -20, { minutes: 2, result: 'no', text: '지금은 필요 없다고 함' });
      act('k5', 'memo', -23, { text: '메시지 보냄', message: { channel: 'sms', ad: false, text: sp.msg } });
      act('k9', 'memo', -8, { text: '소개해 주셔서 감사 인사 드림' });
    }

    // 일정: 오늘 방문 4건 (2건은 끝남 · 2건은 남음) + 내일 1건
    const word = (t.words && t.words.visit) || '방문';
    const h = now.getHours() + now.getMinutes() / 60;
    const slot = v => `${String(Math.floor(v)).padStart(2, '0')}:${v % 1 ? '30' : '00'}`;
    // 2026-12-14 점검: 수원 → 시청을 1시간 사이로 넣어 체험 첫 화면부터 빨간 '시간 부족'이 2개 → 가까운 고객끼리 (이동 30분 안)
    const pick = type === 'route' ? [0, 1, 2, 3] : type === 'b2b' ? [2, 3, 9, 1] : [1, 3, 8, 9];
    // 2026-12-05 실사용 점검: 아침에 열면 앞 2건이 둘 다 07:00 으로 겹쳤어요 → 10:00 부터 (아침 팀 회의 · 이동 뒤), 앞 약속과 2시간씩 (상담 1시간 + 이동 · 여유)
    // 순회형은 30분 머묾 + 이동 · 주차 · 여유 30분 이상 → 1시간 반씩
    const gap = type === 'route' ? 1.5 : 2;
    let prev = -Infinity;
    const times = [h - 3.5, h - 1.5, h + 1, h + 2.5].map(x => { const v = Math.max(10, Math.round(x * 2) / 2, prev + gap); prev = v; return v; });
    for (let i = times.length - 1, cap = 21; i >= 0; i--) { times[i] = Math.min(times[i], cap); cap = times[i] - gap; }   // 밤늦게 열어도 21시 안에서 거꾸로 맞춤
    pick.forEach((k, j) => {
      const c = customers[k], start = slot(times[j]), [hh, mm] = start.split(':').map(Number);
      const endMin = Math.min(hh * 60 + mm + (type === 'route' ? 30 : 60), 23 * 60 + 30);
      schedules.push({ title: `${c.name} ${word}`, category: 'external', date: today, start, end: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`,
        location: c.address || '', mode: 'car', travelMin: 20, bufferMin: 10, visibility: 'normal', status: 'scheduled',
        briefing: { customerKey: c.key, who: c.name, purpose: `${c.stage} 단계 ${word}`, sample: 1 } });
    });
    const c2 = customers[type === 'route' ? 5 : 4];
    schedules.push({ title: `${c2.name} ${word}`, category: 'external', date: A(1), start: '10:30', end: '11:30', location: c2.address || '', mode: 'car', travelMin: 25, bufferMin: 10,
      visibility: 'normal', status: 'scheduled', briefing: { customerKey: c2.key, who: c2.name, purpose: `${c2.stage} 단계 ${word}`, sample: 1 } });
    // 업종 서랍 예시 (교체 시기 · 출석 · 견적 버전 …) — js/shared/packs.js (2026-12-10)
    const P = typeof Packs !== 'undefined' ? Packs : (typeof require === 'function' ? (() => { try { return require('./packs.js'); } catch { return null; } })() : null);
    if (P && P.seed) P.seed(t, customers, activities, A);
    // 이 업종에 없는 칸은 빼요 (직접 만든 업종이 다른 업종 예시를 빌려 쓸 때)
    const keys = new Set(t.fields.map(f => f.key));
    for (const c of customers) for (const k of Object.keys(c.fields)) if (!k.startsWith('__') && !keys.has(k)) delete c.fields[k];
    // 매물 (매물 중개 영업 — 중고차 · 부동산 · 분양): 들어온 날이 다르게 · 하나는 이번 달 판매 완료
    const listings = (sp.listings || []).map(([title, year, km, price, ago], i) => ({ title, price, inAt: A(ago), status: i === 1 && (t.base || t.id) === 'usedcar' ? 'hold' : 'open',
      fields: Object.assign({ __sample: 1 }, year ? { year } : {}, km ? { km } : {}) }));
    if (listings.length) listings.push({ title: sp.listings[0][0] || '매물', price: sp.listings[0][3], inAt: A(-30), status: 'sold', soldAt: A(-3), fields: { __sample: 1 } });
    return { customers, activities, schedules, listings };
  }

  const isSample = c => !!(c && c.fields && c.fields.__sample);
  return { build, isSample, SPEC };
})();
if (typeof module !== 'undefined') module.exports = Samples;
