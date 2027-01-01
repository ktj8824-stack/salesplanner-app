/* =========================================
   세일즈플래너 — 업종 템플릿 엔진 (축 ① 어떤 영업이든)
   업종마다 앱을 따로 만들지 않고, '템플릿' 설정 하나만 바꿔 끼웁니다.
   템플릿 = 진행 단계 + 고객 카드 항목 + 다시 연락 규칙 + 부르는 말
   영업 방식(type) 3가지 — 업종이 달라도 일하는 방식이 같으면 메뉴 · 홈 카드가 같음
     personal : 개인 고객 영업 (보험 · 자동차 · 금융 · 렌탈 · 교육 · 인테리어 · 방문판매 · 부동산)
     b2b      : 기업 수주 영업 (IT·솔루션 · 장비 · 광고 · 자재 — 긴 영업 기간 · 담당자 여럿 · 수주 가능성)
     route    : 거래처 순회 영업 (식자재·유통 · 제약 · 주류 — 정해진 거래처 · 방문 주기 · 주문 · 납품 · 미수금)
   2026-12-08: 고르는 화면은 '묶음' 5개로 더 잘게 (계산은 위 3가지 방식 그대로 씀)
     consult 개인 상담 · store 매장·전시장 · listing 매물 중개(중고차 · 부동산 — 매물과 사는 분 짝 맞추기) · b2b · route
   (화면·네트워크와 상관없는 순수 계산 모듈 → tests/templates-test.cjs)
   ========================================= */
(function (root) {
  const FIELD_TYPES = ['text', 'number', 'date', 'select'];
  const RULE_ON = ['stage', 'field', 'birthday', 'idle', 'cycle'];
  /** 방문 주기 보기 → 날 수 (거래처 순회형) */
  const CLAIM_TASK = '보험금 청구 결과 확인', DRIVE_TASK = '시승 다음 날 · 타 보신 느낌 확인';
  const PRESALE_DAYS = [['sub', '청약일'], ['win', '당첨 발표'], ['sign', '계약일'], ['mid', '중도금']];   // packs.js PRESALE 과 같게 (시험으로 확인)
  const CYCLE = { '매주': 7, '2주': 14, '3주': 21, '한 달': 30, '두 달': 60 };

  /** 영업 방식 3가지 — 메뉴 · 홈 카드 · 부르는 말의 바탕 */
  const TYPES = {
    personal: { id: 'personal', name: '개인 고객 영업', short: '개인 고객', desc: '개인에게 상담하고 계약 · 판매해요', noun: '고객', icon: 'user',
      examples: '보험 · 자동차 · 금융 · 렌탈 · 교육 · 인테리어', modules: ['renewal', 'referral'] },
    b2b: { id: 'b2b', name: '기업 수주 영업', short: '기업 영업', desc: '회사에 제안하고 큰 건을 수주해요', noun: '고객사', icon: 'building',
      examples: 'IT·솔루션 · 장비 · 광고 · 건설자재 · 인력', modules: ['deal'] },
    route: { id: 'route', name: '거래처 순회 영업', short: '거래처 순회', desc: '정해진 거래처를 돌며 주문 · 납품을 챙겨요', noun: '거래처', icon: 'truck',
      examples: '식자재·유통 · 제약·의료기기 · 주류·음료 · 사무용품', modules: ['cycle', 'order'] },
  };
  /** 고르는 화면의 묶음 5개 (2026-12-08) — engine = 계산에 쓰는 영업 방식 */
  const GROUPS = {
    consult: { id: 'consult', engine: 'personal', name: '개인 상담 영업', desc: '상담하고 계약한 뒤 만기 · 갱신 · 재등록까지 챙겨요' },
    store: { id: 'store', engine: 'personal', name: '매장 · 전시장 영업', desc: '매장 · 전시장에 온 손님을 다시 불러 계약까지' },
    listing: { id: 'listing', engine: 'personal', name: '매물 중개 영업', desc: '사려는 분 · 팔려는 분과 매물(차 · 집)을 이어 줘요' },
    b2b: { id: 'b2b', engine: 'b2b', name: '기업 수주 영업', desc: '회사에 제안하고 큰 건을 수주해요' },
    route: { id: 'route', engine: 'route', name: '거래처 순회 영업', desc: '정해진 거래처를 돌며 주문 · 납품을 챙겨요' },
  };
  const GROUP_OF_TYPE = { personal: 'consult', b2b: 'b2b', route: 'route' };
  // 거래처 순회형 · 기업 수주형 공통 칸
  const ROUTE_FIELDS = [
    { key: 'cycle', label: '방문 주기', type: 'select', options: Object.keys(CYCLE) },
    { key: 'items', label: '주요 품목', type: 'text' },
    { key: 'nextDelivery', label: '다음 납품일', type: 'date' },
    { key: 'unpaid', label: '미수금(만 원)', type: 'number' },
  ];
  const DEAL_FIELDS = [
    { key: 'amount', label: '예상 금액(만 원)', type: 'number' },
    { key: 'chance', label: '수주 가능성', type: 'select', options: ['10%', '30%', '50%', '70%', '90%'] },
    { key: 'closeBy', label: '결정 예정일', type: 'date' },
    { key: 'contacts', label: '담당자 · 결정권자', type: 'text' },
  ];
  const LIMITS = { minStages: 2, maxStages: 10, maxFields: 10, maxRules: 20 };

  // 업종 템플릿. rep: 대표 업종(첫 화면에 크게) · hidden: 목록에 안 보이는 '직접 만들기' 바탕
  const BASE = {
    // ── 개인 고객 영업 ──
    insurance: {
      id: 'insurance', type: 'personal', rep: true, name: '보험',
      win: '청약',                                  // 성과로 세는 단계 (본사 실적)
      stages: ['소개', '상담', '설계', '청약', '유지'],
      fields: [
        { key: 'family', label: '가족 구성', type: 'text' },
        { key: 'products', label: '가입 상품', type: 'select', options: ['종신', '정기', '실손', '암', '연금', '운전자', '기타'] },
        { key: 'coverage', label: '보장 내용', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'expiry', label: '만기·갱신일', type: 'date' },
      ],
      rules: [
        { id: 'expiry', on: 'field', field: 'expiry', days: -30, task: '만기·갱신 안내 연락' },
        { id: 'signed', on: 'stage', stage: '청약', days: 30, task: '가입 후 1개월 안부' },
        { id: 'design', on: 'stage', stage: '설계', days: 7, task: '설계안 답변 확인' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 60, task: '두 달째 연락 없음 · 안부' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    auto: {
      id: 'auto', type: 'personal', group: 'store', rep: true, name: '신차·수입차 딜러',
      win: '계약',
      stages: ['문의', '시승', '견적', '계약', '출고'],
      fields: [
        { key: 'model', label: '관심 차종', type: 'text' },
        { key: 'current', label: '보유 차량', type: 'text' },
        { key: 'payment', label: '결제 조건', type: 'select', options: ['현금', '할부', '리스', '렌트'] },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'delivery', label: '출고 예정일', type: 'date' },
      ],
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 3, task: '견적 후 결정 확인' },
        { id: 'after', on: 'stage', stage: '출고', days: 30, task: '출고 1개월 안부' },
        { id: 'delivery', on: 'field', field: 'delivery', days: -1, task: '출고 전날 안내' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 30, task: '한 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    finance: {
      id: 'finance', type: 'personal', name: '금융·대출',
      win: '실행',
      stages: ['문의', '상담', '서류', '심사', '실행'],
      fields: [
        { key: 'product', label: '상품', type: 'select', options: ['신용', '담보', '전세', '사업자', '카드', '기타'] },
        { key: 'amountWant', label: '희망 금액(만 원)', type: 'number' },
        { key: 'docs', label: '받을 서류', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'maturity', label: '만기일', type: 'date' },
      ],
      rules: [
        { id: 'docs', on: 'stage', stage: '서류', days: 3, task: '서류 준비 확인' },
        { id: 'maturity', on: 'field', field: 'maturity', days: -45, task: '만기 전 연장 · 갈아타기 안내' },
        { id: 'after', on: 'stage', stage: '실행', days: 30, task: '실행 1개월 안부' },
        { id: 'idle', on: 'idle', days: 60, task: '두 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    rental: {
      id: 'rental', type: 'personal', group: 'store', name: '렌탈·정수기',
      win: '설치',
      stages: ['문의', '상담', '계약', '설치', '관리'],
      fields: [
        { key: 'product', label: '상품', type: 'text' },
        { key: 'monthly', label: '월 요금(원)', type: 'number' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'contractEnd', label: '약정 만료일', type: 'date' },
      ],
      rules: [
        { id: 'install', on: 'stage', stage: '설치', days: 7, task: '설치 1주 후 사용 확인' },
        { id: 'end', on: 'field', field: 'contractEnd', days: -60, task: '약정 만료 전 재계약 안내' },
        { id: 'idle', on: 'idle', days: 90, task: '석 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '방문', honor: '님' },
    },
    edu: {
      id: 'edu', type: 'personal', name: '교육·학원',
      win: '등록',
      stages: ['문의', '상담', '체험 수업', '등록', '재원'],
      fields: [
        { key: 'student', label: '학생 · 학년', type: 'text' },
        { key: 'subject', label: '과목', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'renew', label: '재등록일', type: 'date' },
      ],
      rules: [
        { id: 'trial', on: 'stage', stage: '체험 수업', days: 2, task: '체험 수업 후 마음 확인' },
        { id: 'renew', on: 'field', field: 'renew', days: -7, task: '재등록 안내' },
      ],
      words: { customer: '학부모님', visit: '상담', honor: '님' },
    },
    interior: {
      id: 'interior', type: 'personal', group: 'store', name: '인테리어·리모델링',
      win: '계약',
      stages: ['문의', '실측', '견적', '계약', '시공', 'A/S'],
      fields: [
        { key: 'site', label: '현장 주소 · 평수', type: 'text' },
        { key: 'budget', label: '예산(만 원)', type: 'number' },
        { key: 'start', label: '시공 시작일', type: 'date' },
      ],
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 5, task: '견적 후 결정 확인' },
        { id: 'start', on: 'field', field: 'start', days: -3, task: '시공 3일 전 안내' },
        { id: 'as', on: 'stage', stage: 'A/S', days: 180, task: '6개월 하자 점검 연락' },
      ],
      words: { customer: '고객님', visit: '방문', honor: '님' },
    },
    realty: {
      id: 'realty', type: 'personal', group: 'listing', name: '부동산 중개',
      win: '계약',
      stages: ['문의', '매물 안내', '현장 방문', '계약', '입주'],
      fields: [
        { key: 'side', label: '구분', type: 'select', options: ['구하는 분', '내놓는 분'] },
        { key: 'want', label: '찾는 조건', type: 'text', hint: '예: 성수동 전세 3억 투룸' },
        { key: 'area', label: '희망 지역', type: 'text' },
        { key: 'budget', label: '예산(만 원)', type: 'number' },
        { key: 'moveIn', label: '입주 시기', type: 'date' },
        { key: 'must', label: '필수 조건', type: 'text' },
        { key: 'leaseEnd', label: '현 거주 만기일', type: 'date' },
      ],
      rules: [
        { id: 'lease', on: 'field', field: 'leaseEnd', days: -60, task: '만기 두 달 전 연락' },
        { id: 'moveIn', on: 'field', field: 'moveIn', days: -14, task: '입주 2주 전 확인' },
        { id: 'tour', on: 'stage', stage: '현장 방문', days: 2, task: '현장 방문 후 마음 확인' },
        { id: 'moved', on: 'stage', stage: '입주', days: 30, task: '입주 1개월 · 불편 없으신지' },
      ],
      words: { customer: '고객님', visit: '안내', honor: '님' },
      listing: { noun: '매물', unit: '건', deal: '거래', fields: [
        { key: 'model', label: '매물', type: 'text', hint: '예: 성수동 투룸 전세' },
        { key: 'price', label: '가격 · 보증금(만 원)', type: 'number' },
        { key: 'size', label: '면적(평)', type: 'number' },
        { key: 'addr', label: '주소', type: 'text' },
      ], staleDays: 45 },
    },
    door: {
      id: 'door', type: 'personal', name: '방문판매·화장품',
      win: '구매',
      stages: ['소개', '체험', '구매', '재구매'],
      fields: [
        { key: 'skin', label: '관심 · 피부 타입', type: 'text' },
        { key: 'bought', label: '산 제품', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'refill', label: '다 쓸 때쯤', type: 'date' },
      ],
      rules: [
        { id: 'trial', on: 'stage', stage: '체험', days: 3, task: '샘플 써 보신 느낌 확인' },
        { id: 'refill', on: 'field', field: 'refill', days: -5, task: '재구매 안내' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 45, task: '한 달 반 연락 없음' },
      ],
      words: { customer: '고객님', visit: '방문', honor: '님' },
    },
    // ── 개인 상담 (2026-12-08 더함) ──
    card: {
      id: 'card', type: 'personal', group: 'consult', name: '카드·금융 모집',
      win: '발급',
      stages: ['소개', '상담', '신청', '발급', '사용 관리'],
      fields: [
        { key: 'product', label: '상품', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'useCheck', label: '실적 확인일', type: 'date' },
      ],
      rules: [
        { id: 'issued', on: 'stage', stage: '발급', days: 14, task: '카드 받으셨는지 · 사용 안내' },
        { id: 'use', on: 'field', field: 'useCheck', days: -5, task: '실적 채우셨는지 확인' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 60, task: '두 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    sangjo: {
      id: 'sangjo', type: 'personal', group: 'consult', name: '상조·장례',
      win: '가입',
      stages: ['소개', '상담', '가입', '유지'],
      fields: [
        { key: 'product', label: '상품 · 구좌', type: 'text' },
        { key: 'family', label: '가족 · 대상 어르신', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'paidUntil', label: '납입 완료 예정일', type: 'date' },
      ],
      rules: [
        { id: 'join', on: 'stage', stage: '가입', days: 30, task: '가입 후 1개월 안부' },
        { id: 'paid', on: 'field', field: 'paidUntil', days: -30, task: '납입 완료 · 추가 상품 안내' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 90, task: '석 달째 연락 없음 · 안부' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    fitness: {
      id: 'fitness', type: 'personal', group: 'consult', name: '헬스·PT·필라테스',
      win: '등록',
      stages: ['문의', '체험', '등록', '이용 중', '재등록'],
      fields: [
        { key: 'goal', label: '목표', type: 'text' },
        { key: 'pass', label: '이용권 · PT 횟수', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'passEnd', label: '이용권 끝나는 날', type: 'date' },
      ],
      rules: [
        { id: 'trial', on: 'stage', stage: '체험', days: 1, task: '체험 후 마음 확인' },
        { id: 'end', on: 'field', field: 'passEnd', days: -10, task: '재등록 안내' },
        { id: 'idle', on: 'idle', days: 14, task: '2주째 안 오심 · 안부' },
      ],
      words: { customer: '회원님', visit: '상담', honor: '님' },
    },
    // ── 매장 · 전시장 ──
    phone: {
      id: 'phone', type: 'personal', group: 'store', name: '휴대폰 매장',
      win: '개통',
      stages: ['방문 상담', '견적', '개통', '관리'],
      fields: [
        { key: 'model', label: '관심 기종', type: 'text' },
        { key: 'carrier', label: '통신사 · 요금제', type: 'text' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'contractEnd', label: '약정 끝나는 날', type: 'date' },
      ],
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 2, task: '견적 후 결정 확인' },
        { id: 'open', on: 'stage', stage: '개통', days: 7, task: '개통 1주 후 불편 없는지' },
        { id: 'end', on: 'field', field: 'contractEnd', days: -45, task: '약정 끝나기 전 기기 변경 안내' },
        { id: 'idle', on: 'idle', days: 120, task: '넉 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    furniture: {
      id: 'furniture', type: 'personal', group: 'store', name: '가구·가전 매장',
      win: '계약',
      stages: ['방문 상담', '견적', '계약', '배송·설치', '관리'],
      fields: [
        { key: 'interest', label: '관심 제품', type: 'text' },
        { key: 'budget', label: '예산(만 원)', type: 'number' },
        { key: 'moveIn', label: '이사 · 입주일', type: 'date' },
        { key: 'delivery', label: '배송 · 설치일', type: 'date' },
      ],
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 3, task: '견적 후 결정 확인' },
        { id: 'delivery', on: 'field', field: 'delivery', days: -1, task: '배송 전날 시간 안내' },
        { id: 'after', on: 'stage', stage: '배송·설치', days: 14, task: '설치 2주 후 만족 확인' },
        { id: 'moveIn', on: 'field', field: 'moveIn', days: -30, task: '이사 한 달 전 연락' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    // ── 매물 중개 ──
    usedcar: {
      id: 'usedcar', type: 'personal', group: 'listing', rep: true, name: '중고차 매매',
      win: '계약',
      stages: ['문의', '매물 안내', '실차 확인', '계약', '출고·이전'],
      fields: [
        { key: 'side', label: '구분', type: 'select', options: ['사려는 분', '팔려는 분'] },
        { key: 'want', label: '찾는 차 · 파는 차', type: 'text', hint: '예: 그랜저 2,000만 원 5만 km 이하' },
        { key: 'budget', label: '예산 · 희망가(만 원)', type: 'number' },
        { key: 'payment', label: '결제', type: 'select', options: ['현금', '할부', '리스', '대차(타던 차 넘김)'] },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'insurance', label: '보험 만기일', type: 'date' },
        { key: 'carDoc', label: '서류', type: 'text', hint: '성능점검 · 이전 · 보험 · 할부' },
      ],
      rules: [
        { id: 'tour', on: 'stage', stage: '실차 확인', days: 2, task: '차 보고 가신 뒤 마음 확인' },
        { id: 'week', on: 'stage', stage: '출고·이전', days: 7, task: '출고 1주 · 차 괜찮으신지' },
        { id: 'month', on: 'stage', stage: '출고·이전', days: 30, task: '출고 1개월 · 점검 안내' },
        { id: 'swap', on: 'stage', stage: '출고·이전', days: 1095, task: '3년 · 차 바꿀 때 안내' },
        { id: 'ins', on: 'field', field: 'insurance', days: -30, task: '보험 만기 안내' },
        { id: 'idle', on: 'idle', days: 30, task: '한 달째 연락 없음 · 새 매물 안내' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
      listing: { noun: '차', unit: '대', fields: [
        { key: 'model', label: '차종', type: 'text', hint: '예: 그랜저 IG 2.5' },
        { key: 'year', label: '연식', type: 'number' },
        { key: 'km', label: '주행거리(km)', type: 'number' },
        { key: 'price', label: '가격(만 원)', type: 'number' },
        { key: 'plate', label: '차량 번호', type: 'text', hint: '뒷 4자리' },
      ], staleDays: 30 },
    },
    presale: {
      id: 'presale', type: 'personal', group: 'listing', name: '분양 상담',
      win: '청약·계약',
      stages: ['문의', '방문 상담', '모델하우스', '청약·계약', '입주'],
      fields: [
        { key: 'want', label: '찾는 조건', type: 'text', hint: '예: 84타입 5억 이하 10층 이상' },
        { key: 'budget', label: '예산(만 원)', type: 'number' },
        { key: 'referrer', label: '소개해 준 분', type: 'text' },
        { key: 'moveIn', label: '입주 예정일', type: 'date' },
      ],
      rules: [
        { id: 'mh', on: 'stage', stage: '모델하우스', days: 2, task: '모델하우스 다녀가신 뒤 마음 확인' },
        { id: 'contract', on: 'stage', stage: '청약·계약', days: 30, task: '계약 1개월 · 중도금 일정 안내' },
        { id: 'moveIn', on: 'field', field: 'moveIn', days: -60, task: '입주 두 달 전 안내' },
        { id: 'idle', on: 'idle', days: 21, task: '3주째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
      listing: { noun: '세대', unit: '세대', fields: [
        { key: 'model', label: '동 · 층 · 타입', type: 'text', hint: '예: 102동 15층 84A' },
        { key: 'price', label: '분양가(만 원)', type: 'number' },
        { key: 'floor', label: '층', type: 'number' },
      ], staleDays: 60 },
    },
    // ── 기업 수주 영업 ──
    b2b: {
      id: 'b2b', type: 'b2b', rep: true, name: 'IT·솔루션',
      win: '수주',
      stages: ['발굴', '미팅', '제안', '협상', '수주'],
      fields: DEAL_FIELDS.concat([
        { key: 'size', label: '회사 규모', type: 'text' },
        { key: 'renewal', label: '계약 갱신일', type: 'date' },
      ]),
      rules: [
        { id: 'proposal', on: 'stage', stage: '제안', days: 7, task: '제안서 검토 확인' },
        { id: 'close', on: 'field', field: 'closeBy', days: -3, task: '결정 3일 전 마지막 확인' },
        { id: 'renewal', on: 'field', field: 'renewal', days: -60, task: '계약 갱신 협의' },
        { id: 'idle', on: 'idle', days: 21, task: '3주째 연락 없음' },
      ],
      words: { customer: '담당자님', visit: '미팅', honor: '님' },
    },
    equipment: {
      id: 'equipment', type: 'b2b', name: '장비·기계·자재',
      win: '수주',
      stages: ['발굴', '방문', '견적', '협상', '수주', '납품'],
      fields: DEAL_FIELDS.concat([{ key: 'spec', label: '필요 사양', type: 'text' }, { key: 'delivery', label: '납품 예정일', type: 'date' }]),
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 7, task: '견적 검토 확인' },
        { id: 'close', on: 'field', field: 'closeBy', days: -3, task: '결정 3일 전 마지막 확인' },
        { id: 'delivery', on: 'field', field: 'delivery', days: -2, task: '납품 이틀 전 확인' },
        { id: 'idle', on: 'idle', days: 30, task: '한 달째 연락 없음' },
      ],
      words: { customer: '담당자님', visit: '방문', honor: '님' },
    },
    ad: {
      id: 'ad', type: 'b2b', name: '광고·마케팅 대행',
      win: '계약',
      stages: ['발굴', '미팅', '제안', '계약', '운영', '재계약'],
      fields: DEAL_FIELDS.concat([{ key: 'channel', label: '채널 (검색 · SNS · 영상 …)', type: 'text' }, { key: 'renewal', label: '계약 끝나는 날', type: 'date' }]),
      rules: [
        { id: 'proposal', on: 'stage', stage: '제안', days: 5, task: '제안서 검토 확인' },
        { id: 'report', on: 'stage', stage: '운영', days: 30, task: '한 달 성과 보고' },
        { id: 'renewal', on: 'field', field: 'renewal', days: -30, task: '재계약 협의' },
        { id: 'idle', on: 'idle', days: 21, task: '3주째 연락 없음' },
      ],
      words: { customer: '담당자님', visit: '미팅', honor: '님' },
    },
    staffing: {
      id: 'staffing', type: 'b2b', name: '인력 파견·용역',
      win: '계약',
      stages: ['발굴', '미팅', '견적', '계약', '투입', '재계약'],
      fields: DEAL_FIELDS.concat([{ key: 'headcount', label: '필요 인원', type: 'number' }, { key: 'renewal', label: '계약 끝나는 날', type: 'date' }]),
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 5, task: '견적 검토 확인' },
        { id: 'start', on: 'stage', stage: '투입', days: 7, task: '투입 1주 · 현장 만족 확인' },
        { id: 'renewal', on: 'field', field: 'renewal', days: -45, task: '재계약 협의' },
        { id: 'idle', on: 'idle', days: 30, task: '한 달째 연락 없음' },
      ],
      words: { customer: '담당자님', visit: '미팅', honor: '님' },
    },
    franchise: {
      id: 'franchise', type: 'b2b', name: '프랜차이즈 가맹',
      win: '가맹 계약',
      stages: ['문의', '설명회 · 미팅', '상권 조사', '가맹 계약', '오픈'],
      fields: DEAL_FIELDS.concat([{ key: 'area', label: '희망 지역 · 상권', type: 'text' }, { key: 'openAt', label: '오픈 예정일', type: 'date' }]),
      rules: [
        { id: 'meet', on: 'stage', stage: '설명회 · 미팅', days: 3, task: '설명회 뒤 마음 확인' },
        { id: 'open', on: 'field', field: 'openAt', days: -14, task: '오픈 2주 전 준비 점검' },
        { id: 'after', on: 'stage', stage: '오픈', days: 30, task: '오픈 1개월 · 매출 확인' },
        { id: 'idle', on: 'idle', days: 21, task: '3주째 연락 없음' },
      ],
      words: { customer: '예비 점주님', visit: '미팅', honor: '님' },
    },
    // ── 거래처 순회 영업 ──
    food: {
      id: 'food', type: 'route', rep: true, name: '식자재·유통 납품',
      win: '정기 거래',
      stages: ['신규 발굴', '샘플·견적', '첫 주문', '정기 거래'],
      fields: ROUTE_FIELDS.concat([{ key: 'owner', label: '사장님 · 담당자', type: 'text' }]),
      rules: [
        { id: 'cycle', on: 'cycle', field: 'cycle', days: 0, task: '방문 주기 — 들를 때예요' },
        { id: 'delivery', on: 'field', field: 'nextDelivery', days: -1, task: '납품 전날 확인' },
        { id: 'sample', on: 'stage', stage: '샘플·견적', days: 5, task: '샘플 · 견적 반응 확인' },
      ],
      words: { customer: '사장님', visit: '방문', honor: '사장님' },
    },
    pharma: {
      id: 'pharma', type: 'route', name: '제약·의료기기',
      win: '처방·도입',
      stages: ['방문', '디테일링', '샘플', '처방·도입'],
      // 납품 · 미수금 칸은 그대로 둠 — 의료기기 · 직거래(직납) 품목은 영업사원이 납품 · 수금까지 챙김
      fields: ROUTE_FIELDS.map(f => (f.key === 'items' ? Object.assign({}, f, { label: '처방 · 납품 품목' }) : f)).concat([
        { key: 'dept', label: '진료과', type: 'text' },
        { key: 'bestTime', label: '선호 방문 시간', type: 'text' },
        { key: 'rival', label: '쓰는 경쟁 제품', type: 'text' },
      ]),
      rules: [
        { id: 'cycle', on: 'cycle', field: 'cycle', days: 0, task: '방문 주기 — 들를 때예요' },
        { id: 'sample', on: 'stage', stage: '샘플', days: 14, task: '샘플 반응 확인' },
        { id: 'delivery', on: 'field', field: 'nextDelivery', days: -1, task: '납품 전날 확인' },
      ],
      words: { customer: '원장님', visit: '방문', honor: '원장님' },
    },
    liquor: {
      id: 'liquor', type: 'route', name: '주류·음료',
      win: '정기 거래',
      stages: ['신규 발굴', '시음·제안', '입점', '정기 거래'],
      fields: ROUTE_FIELDS.concat([{ key: 'owner', label: '사장님 · 담당자', type: 'text' }]),
      rules: [
        { id: 'cycle', on: 'cycle', field: 'cycle', days: 0, task: '방문 주기 — 들를 때예요' },
        { id: 'delivery', on: 'field', field: 'nextDelivery', days: -1, task: '납품 전날 확인' },
        { id: 'trial', on: 'stage', stage: '시음·제안', days: 7, task: '시음 반응 확인' },
      ],
      words: { customer: '사장님', visit: '방문', honor: '사장님' },
    },
    goods: {
      id: 'goods', type: 'route', name: '생활용품·사무용품 유통',
      win: '정기 거래',
      stages: ['신규 발굴', '샘플·견적', '첫 주문', '정기 거래'],
      fields: ROUTE_FIELDS.concat([{ key: 'owner', label: '사장님 · 담당자', type: 'text' }]),
      rules: [
        { id: 'cycle', on: 'cycle', field: 'cycle', days: 0, task: '방문 주기 — 들를 때예요' },
        { id: 'delivery', on: 'field', field: 'nextDelivery', days: -1, task: '납품 전날 확인' },
        { id: 'sample', on: 'stage', stage: '샘플·견적', days: 5, task: '샘플 · 견적 반응 확인' },
      ],
      words: { customer: '사장님', visit: '방문', honor: '사장님' },
    },
    // ── 직접 만들기 바탕 (업종 이름은 사용자가 적은 대로) ──
    'gen-personal': {
      id: 'gen-personal', type: 'personal', hidden: true, name: '개인 고객 영업',
      win: '계약', stages: ['문의', '상담', '제안', '계약', '관리'],
      fields: [{ key: 'interest', label: '관심 상품', type: 'text' }, { key: 'referrer', label: '소개해 준 분', type: 'text' }, { key: 'renew', label: '만기 · 재구매 시기', type: 'date' }],
      rules: [
        { id: 'proposal', on: 'stage', stage: '제안', days: 5, task: '제안 후 결정 확인' },
        { id: 'renew', on: 'field', field: 'renew', days: -30, task: '만기 · 재구매 안내' },
        { id: 'bday', on: 'birthday', days: 0, task: '생일 축하 연락' },
        { id: 'idle', on: 'idle', days: 45, task: '한 달 반 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    'gen-store': {
      id: 'gen-store', type: 'personal', group: 'store', hidden: true, name: '매장 · 전시장 영업',
      win: '계약', stages: ['방문 상담', '견적', '계약', '관리'],
      fields: [{ key: 'interest', label: '관심 제품', type: 'text' }, { key: 'referrer', label: '소개해 준 분', type: 'text' }, { key: 'renew', label: '교체 · 재구매 시기', type: 'date' }],
      rules: [
        { id: 'quote', on: 'stage', stage: '견적', days: 3, task: '견적 후 결정 확인' },
        { id: 'after', on: 'stage', stage: '계약', days: 14, task: '구매 2주 후 만족 확인' },
        { id: 'renew', on: 'field', field: 'renew', days: -30, task: '교체 · 재구매 안내' },
        { id: 'idle', on: 'idle', days: 60, task: '두 달째 연락 없음' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
    },
    'gen-listing': {
      id: 'gen-listing', type: 'personal', group: 'listing', hidden: true, name: '매물 중개 영업',
      win: '계약', stages: ['문의', '매물 안내', '현장 확인', '계약', '인도'],
      fields: [{ key: 'side', label: '사려는 분 · 팔려는 분', type: 'select', options: ['사려는 분', '팔려는 분'] }, { key: 'want', label: '찾는 조건', type: 'text' }, { key: 'budget', label: '예산(만 원)', type: 'number' }, { key: 'referrer', label: '소개해 준 분', type: 'text' }],
      rules: [
        { id: 'tour', on: 'stage', stage: '현장 확인', days: 2, task: '보고 가신 뒤 마음 확인' },
        { id: 'after', on: 'stage', stage: '인도', days: 30, task: '인도 1개월 안부' },
        { id: 'idle', on: 'idle', days: 30, task: '한 달째 연락 없음 · 새 매물 안내' },
      ],
      words: { customer: '고객님', visit: '상담', honor: '님' },
      listing: { noun: '매물', unit: '건', fields: [
        { key: 'model', label: '매물 이름', type: 'text' },
        { key: 'price', label: '가격(만 원)', type: 'number' },
      ], staleDays: 30 },
    },
    'gen-b2b': {
      id: 'gen-b2b', type: 'b2b', hidden: true, name: '기업 수주 영업',
      win: '수주', stages: ['발굴', '미팅', '제안', '협상', '수주'],
      fields: DEAL_FIELDS.slice(),
      rules: [
        { id: 'proposal', on: 'stage', stage: '제안', days: 7, task: '제안 검토 확인' },
        { id: 'close', on: 'field', field: 'closeBy', days: -3, task: '결정 3일 전 마지막 확인' },
        { id: 'idle', on: 'idle', days: 21, task: '3주째 연락 없음' },
      ],
      words: { customer: '담당자님', visit: '미팅', honor: '님' },
    },
    'gen-route': {
      id: 'gen-route', type: 'route', hidden: true, name: '거래처 순회 영업',
      win: '정기 거래', stages: ['신규 발굴', '제안', '첫 거래', '정기 거래'],
      fields: ROUTE_FIELDS.concat([{ key: 'owner', label: '담당자', type: 'text' }]),
      rules: [
        { id: 'cycle', on: 'cycle', field: 'cycle', days: 0, task: '방문 주기 — 들를 때예요' },
        { id: 'delivery', on: 'field', field: 'nextDelivery', days: -1, task: '납품 전날 확인' },
      ],
      words: { customer: '담당자님', visit: '방문', honor: '님' },
    },
  };

  /** 업종 찾기 낱말 (2026-12-10) — 고르는 화면 검색칸. 업종 이름에 없는 말로 찾아도 나오게 */
  const KEYWORDS = {
    insurance: '보험 설계사 FC 재무 종신 실손 암보험 연금 GA 생명 손해',
    auto: '자동차 신차 수입차 딜러 카마스터 영업소 전시장 차 벤츠 BMW 현대 기아',
    finance: '금융 대출 은행 담보 전세자금 신용 대출상담 캐피탈 저축은행',
    rental: '렌탈 정수기 공기청정기 비데 안마의자 코웨이 매트리스 구독',
    edu: '교육 학원 과외 학습지 어학 입시 상담실장 유치원',
    interior: '인테리어 리모델링 시공 욕실 도배 바닥 집수리 창호 샷시',
    realty: '부동산 공인중개 중개사 아파트 전세 월세 매매 원룸 상가 오피스텔 집',
    door: '방문판매 화장품 뷰티 건강식품 다단계 네트워크 카운셀러 방판',
    card: '카드 신용카드 카드모집 모집인 금융상품 통장',
    sangjo: '상조 장례 선수금 라이프',
    fitness: '헬스 PT 필라테스 요가 피트니스 짐 트레이너 회원권 골프',
    phone: '휴대폰 핸드폰 폰 통신 대리점 판매점 인터넷 TV 개통',
    furniture: '가구 가전 매장 침대 소파 냉장고 에어컨 혼수 주방',
    usedcar: '중고차 매매상사 딜러 차 매입 판매 수출',
    presale: '분양 모델하우스 청약 아파트 오피스텔 상가 지식산업센터',
    b2b: 'IT 솔루션 소프트웨어 SaaS 시스템 보안 클라우드 전산 기업 영업',
    equipment: '장비 기계 자재 설비 공구 산업 건설 부품 산업용',
    ad: '광고 마케팅 대행 홍보 SNS 온라인 검색광고 디자인',
    staffing: '인력 파견 용역 아웃소싱 경비 청소 도급 채용',
    franchise: '프랜차이즈 가맹 창업 가맹점 개발 본사',
    food: '식자재 유통 납품 식당 급식 농산물 정육 수산 도매',
    pharma: '제약 의료기기 MR 병원 약국 영업 의약품 의원 치과',
    liquor: '주류 음료 맥주 소주 와인 생수 업소 술',
    goods: '생활용품 사무용품 문구 소모품 위생 포장재 납품 도매',
  };
  const norm = s => String(s || '').toLowerCase().replace(/[\s·.,/()\-]+/g, '');

  // ---- 날짜 (기기 시간대와 상관없이 'YYYY-MM-DD' 문자열로만 계산) ----
  const toDay = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const addDays = (s, n) => fromDay(toDay(s) + n);
  const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && fromDay(toDay(s)) === String(s);   // 2월 30일 같은 날짜는 거절
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---- 우리 말로 바꾸기 (2026-12-10) ----
  // 업종마다 단계 · 칸 · 부르는 말을 사용자(또는 본사)가 자기 말로 바꿀 수 있어요.
  //   EDITS[업종 id] = { stages: { 원래 단계: 바꾼 이름 }, fields: { 칸 key: 바꾼 이름 }, words: { noun, customer, visit }, order: [원래 단계 이름을 새 순서로] }
  // 순서: 성과 단계(계약 · 수주 …)는 자리 그대로, 그 앞 단계끼리 · 뒤 단계끼리만 바꿈 (관리 일정 · 이번 달 성과 · 업종 옮기기가 '성과 단계 앞/뒤'로 계산해서)
  // 서버에는 늘 '원래 단계 이름'으로 저장하고(toCanon), 화면 · 계산은 바꾼 이름으로 해요(fromCanon).
  // 그래서 이름을 바꿔도 저장된 고객은 그대로이고, 본사와 팀원이 같은 고객을 다른 이름으로 봐도 섞이지 않아요.
  const EDITS = {};
  const EDIT_MAX = { stage: 20, field: 20, word: 10 };
  /** 뺀 단계에 저장된 고객은 가까운 단계로 보여 줌: 더한 단계를 뺐으면 gone 표 · 원래 단계를 뺐으면 원래 순서에서 바로 앞(없으면 뒤) 남은 단계 */
  function goneTo(id, e, s) {
    const order = e.order; if (!order) return s;
    for (let n = 0; n < 5 && !order.includes(s); n++) {
      if (e.gone && e.gone[s]) { s = e.gone[s]; continue; }
      const st = (BASE[id] || {}).stages || [], i = st.indexOf(s); if (i < 0) return s;   // 모르는 이름은 그대로
      let hit = null;
      for (let k = i - 1; k >= 0 && !hit; k--) if (order.includes(st[k])) hit = st[k];
      for (let k = i + 1; k < st.length && !hit; k++) if (order.includes(st[k])) hit = st[k];
      s = hit || order[0];
    }
    return s;
  }
  function applyEdit(c, e) {
    if (!e) return c;
    if (Array.isArray(e.order) && e.order.length) {   // 순서 · 더한 단계 · 뺀 단계 (원래 이름으로 · cleanEdit 가 검사함)
      c.stages = e.order.slice();
      c.rules = (c.rules || []).filter(r => !r.stage || c.stages.includes(r.stage));   // 뺀 단계의 자동 규칙은 버림
    }
    if (e.stages) {
      const m = s => e.stages[s] || s;
      c.stages = c.stages.map(m);
      if (c.win) c.win = m(c.win);
      c.rules = (c.rules || []).map(r => (r.stage ? Object.assign({}, r, { stage: m(r.stage) }) : r));
    }
    if (e.fields) c.fields = (c.fields || []).map(f => (e.fields[f.key] ? Object.assign({}, f, { label: e.fields[f.key] }) : f));
    if (e.words) c.words = Object.assign({}, c.words || {}, e.words);
    return c;
  }

  const Templates = {
    FIELD_TYPES, RULE_ON, LIMITS, TYPES, CYCLE, GROUPS,
    /** 묶음 (업종 id 또는 템플릿) — 고르는 화면 · 머리 글자용. 계산은 type() */
    group(t) {
      const b = typeof t === 'string' ? BASE[t] : t;
      const g = b && (b.group || (BASE[b.id] && BASE[b.id].group));
      return GROUPS[g] || GROUPS[GROUP_OF_TYPE[(b && b.type) || 'personal']] || GROUPS.consult;
    },
    /** 묶음 안 업종 목록 */
    listGroup(gid) { return this.list().filter(t => this.group(t.id).id === gid); },
    /** 매물 관리가 있는 업종이면 그 설정 (중고차 · 부동산 · 분양) */
    listing(t) { const b = typeof t === 'string' ? BASE[t] : t; return (b && (b.listing || (BASE[b.id] && BASE[b.id].listing))) || null; },

    KEYWORDS,
    /** 업종 찾기 — 이름 · 찾기 낱말 · 묶음 이름에서. 이름이 앞에서 맞으면 먼저. 빈 말이면 [] */
    search(q) {
      const k = norm(q); if (!k) return [];
      // 띄어 쓴 말은 낱말마다도 찾아 합침 ('세차 용품' → '용품'으로 생활용품)
      const parts = String(q).trim().split(/\s+/).filter(x => norm(x));
      if (parts.length > 1) {
        const whole = this._search(k), seen = new Set(whole.map(t => t.id)), more = [];
        for (const w of parts) for (const t of this._search(norm(w))) if (!seen.has(t.id)) { seen.add(t.id); more.push(t); }
        return whole.concat(more);
      }
      return this._search(k);
    },
    _search(k) {
      const out = [];
      for (const t of this.list()) {
        const name = norm(t.name), words = String(KEYWORDS[t.id] || '').split(/\s+/).map(norm).filter(Boolean);
        let score = 0;
        const one = k.length < 2;   // 한 글자('차' · '약')는 낱말 앞에서만 — '프랜차이즈'에 '차'가 걸리지 않게
        if (name.startsWith(k)) score = 4;
        else if (!one && name.includes(k)) score = 3;
        else if (words.some(w => w === k)) score = 2.5;
        else if (words.some(w => w.startsWith(k) || (!one && (w.includes(k) || (w.length >= 2 && k.includes(w)))))) score = 2;
        else if (!one && norm(this.group(t.id).name).includes(k)) score = 1;
        if (score) out.push({ t, score: score + words.filter(w => w.length >= 2 && k.includes(w)).length / 10 });   // 여러 낱말이 맞으면 조금 위로
      }
      return out.sort((a, b) => b.score - a.score || (b.t.rep ? 1 : 0) - (a.t.rep ? 1 : 0)).map(x => x.t);
    },
    /** 업종 목록 (첫 화면용 · '직접 만들기' 바탕은 뺌). type 을 주면 그 방식만 */
    list(type) { return Object.values(BASE).filter(t => !t.hidden && (!type || t.type === type)).map(t => ({ id: t.id, name: t.name, type: t.type, rep: !!t.rep, stages: ((EDITS[t.id] && EDITS[t.id].order) || t.stages).map(s => this.fromCanon(t.id, s)) })); },

    /** 기본 템플릿 하나 (복사본 — 고쳐도 원본은 그대로). label: 직접 적은 업종 이름 */
    get(id, label) {
      const t = BASE[id]; if (!t) throw new Error('없는 업종 템플릿: ' + id);
      const c = applyEdit(clone(t), EDITS[id]); if (label && String(label).trim()) c.name = String(label).trim().slice(0, 20);
      return c;
    },
    has(id) { return !!BASE[id]; },

    // ---- 우리 말로 바꾸기 ----
    /** 지금 쓰는 바꾼 이름들 전부 바꿔 끼우기 { 업종 id: edit } (앱을 열 때 · 저장한 뒤) */
    // 서버에서 온 이름도 다시 정리 (앱을 거치지 않고 넣은 꺾쇠 · 따옴표 · 긴 글 · 모르는 칸은 버림 · 잘못된 건 통째로 무시)
    setEdits(map) {
      Object.keys(EDITS).forEach(k => delete EDITS[k]);
      Object.entries(map && typeof map === 'object' ? map : {}).forEach(([k, e]) => {
        if (!BASE[k] || !e || typeof e !== 'object') return;
        let c = null; try { c = this.cleanEdit(k, e); } catch { /* 겹치는 이름 등 */ }
        if (c) EDITS[k] = c;
      });
    },
    /** 이 업종에 바꾼 이름 (없으면 null) */
    edit(id) { return EDITS[id] ? clone(EDITS[id]) : null; },
    /** 원래 템플릿 (바꾼 이름 없이) — 고치는 화면에서 '기본: …' 보여 줄 때 */
    original(id) { const t = BASE[id]; if (!t) throw new Error('없는 업종 템플릿: ' + id); return clone(t); },
    /** 저장된 원래 단계 이름 → 화면 이름 */
    fromCanon(id, stage) { const e = EDITS[id]; if (!e) return stage; const s = goneTo(id, e, stage); return (e.stages && e.stages[s]) || s; },
    /** 화면 이름 → 저장할 원래 단계 이름 */
    toCanon(id, stage) {
      const e = EDITS[id]; if (!e || !e.stages) return stage;
      const hit = Object.keys(e.stages).find(k => e.stages[k] === stage);
      return hit || stage;
    },
    /** 단계 목록(원래 이름 · 더한 단계는 만든 때 이름)이 쓸 수 있는 모양인가:
     *  성과 단계는 꼭 있고, 원래 단계는 성과 단계 앞/뒤 제 쪽에 그대로 (더한 단계는 어디든) · 겹침 없음 · 개수는 validate 가 봄 */
    orderOk(id, order) {
      if (!BASE[id] || !Array.isArray(order) || !order.length || order.length > 20) return false;
      const st = BASE[id].stages, win = this.winStage(BASE[id]), w = st.indexOf(win), wi = order.indexOf(win);
      if (wi < 0 || new Set(order).size !== order.length || order.some(s => typeof s !== 'string' || !s.trim())) return false;
      return order.every((s, i) => { const b = st.indexOf(s); return b < 0 || b === w || (b < w) === (i < wi); });
    },
    /** 이 edit 에서 저장 이름 s 인 고객이 보일 단계 (뺀 단계면 가까운 단계 · 원래 이름) */
    landOn(id, e, s) { return e ? goneTo(id, e, s) : s; },
    /** 단계 이름 정리 (꺾쇠 · 따옴표 빼고 20자) — 새 단계 만들 때 */
    cleanName(v) { return String(v == null || typeof v === 'object' ? '' : v).replace(/[<>"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, EDIT_MAX.stage); },
    /** 코드에 적힌 원래 단계 이름('계약' 등)이 이 템플릿에서 뭐라고 불리는지 */
    st(t, stage) { return this.fromCanon(t && (t.base || t.id), stage); },
    /**
     * 바꾼 이름 정리 + 검사. 비었거나 원래와 같은 이름은 빼고, 겹치는 단계 이름은 오류.
     * → 깨끗한 edit (바꾼 게 없으면 null). 잘못되면 Error(errors)
     */
    cleanEdit(id, e) {
      const base = this.original(id), out = {}, errors = [];
      const tidy = (v, n) => String(v == null || typeof v === 'object' ? '' : v).replace(/[<>"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
      // 단계 목록: 모양이 맞고 원래와 다를 때만 (화면이 막아 둬서 잘못된 건 서버에서 온 것뿐 → 버림)
      const ord = e && Array.isArray(e.order) ? e.order.map(x => tidy(x, EDIT_MAX.stage)) : null;
      if (ord && this.orderOk(id, ord) && (ord.length !== base.stages.length || ord.some((s, i) => s !== base.stages[i]))) out.order = ord;
      const seq = out.order || base.stages;
      // 뺀 '더한 단계'에 있던 고객이 갈 곳 { 뺀 단계: 남은 단계 }
      const gone = {};
      Object.entries((e && e.gone && typeof e.gone === 'object') ? e.gone : {}).slice(0, 30).forEach(([k, v]) => { k = tidy(k, EDIT_MAX.stage); v = tidy(v, EDIT_MAX.stage); if (k && v && seq.includes(v) && !seq.includes(k) && !base.stages.includes(k)) gone[k] = v; });
      if (out.order && Object.keys(gone).length) out.gone = gone;
      const st = {};
      seq.forEach(s => { const v = tidy(e && e.stages && e.stages[s], EDIT_MAX.stage); if (v && v !== s) st[s] = v; });
      if (Object.keys(st).length) out.stages = st;
      const fl = {};
      (base.fields || []).forEach(f => { const v = tidy(e && e.fields && e.fields[f.key], EDIT_MAX.field); if (v && v !== f.label) fl[f.key] = v; });
      if (Object.keys(fl).length) out.fields = fl;
      const w = {};
      const defWord = k => (k === 'noun' ? this.type(id).noun : this.word(base, k));
      ['noun', 'customer', 'visit'].forEach(k => { const v = tidy(e && e.words && e.words[k], EDIT_MAX.word); if (v && v !== defWord(k)) w[k] = v; });
      if (Object.keys(w).length) out.words = w;
      const names = seq.map(s => st[s] || s);
      const dup = names.filter((n, i) => names.indexOf(n) !== i);
      if (dup.length) errors.push(`같은 이름의 단계가 있어요: ${[...new Set(dup)].join(', ')}`);
      const v = this.validate(applyEdit(clone(base), out));
      v.errors.forEach(x => { if (!errors.includes(x) && !/^같은 이름의 단계/.test(x)) errors.push(x); });
      if (errors.length) { const err = new Error(errors.join(' · ')); err.errors = errors; throw err; }
      return Object.keys(out).length ? out : null;
    },

    /** 영업 방식 정보 (업종 id 또는 템플릿) */
    type(t) {
      const id = typeof t === 'string' ? (BASE[t] || {}).type : t && t.type, ty = TYPES[id] || TYPES.personal;
      // '우리 말로'에서 목록 이름(고객 · 거래처 · 회원 …)을 바꿨으면 그 이름
      return t && typeof t === 'object' && t.words && t.words.noun ? Object.assign({}, ty, { noun: t.words.noun }) : ty;
    },

    /** '직접 만들기' 질문 두 개 → 영업 방식 · 바탕 템플릿
     *  who: 'person'(개인) | 'company'(사업자) · how: 'once'(한 번 크게) | 'repeat'(계속 거래) */
    pickType(who, how) {
      const type = who === 'person' ? 'personal' : how === 'repeat' ? 'route' : 'b2b';
      return { type, base: 'gen-' + type };
    },

    /** 템플릿 검사 — 회사 템플릿·내 템플릿을 저장하기 전에 꼭 거침 */
    validate(t) {
      const errors = [];
      if (!t || typeof t !== 'object') return { ok: false, errors: ['템플릿이 비었어요'] };
      if (!String(t.name || '').trim()) errors.push('업종 이름이 없어요');
      const st = Array.isArray(t.stages) ? t.stages.map(s => String(s).trim()) : [];
      if (st.length < LIMITS.minStages || st.length > LIMITS.maxStages) errors.push(`진행 단계는 ${LIMITS.minStages}~${LIMITS.maxStages}개여야 해요`);
      if (st.some(s => !s)) errors.push('이름 없는 단계가 있어요');
      if (new Set(st).size !== st.length) errors.push('같은 이름의 단계가 있어요');
      const fields = Array.isArray(t.fields) ? t.fields : [];
      if (fields.length > LIMITS.maxFields) errors.push(`고객 항목은 ${LIMITS.maxFields}개까지예요`);
      const keys = new Set();
      for (const f of fields) {
        if (!f || !String(f.key || '').trim() || !String(f.label || '').trim()) { errors.push('이름 없는 항목이 있어요'); continue; }
        if (keys.has(f.key)) errors.push(`항목 키가 겹쳐요: ${f.key}`);
        keys.add(f.key);
        if (!FIELD_TYPES.includes(f.type)) errors.push(`항목 종류가 이상해요: ${f.label}`);
        if (f.type === 'select' && !(Array.isArray(f.options) && f.options.length)) errors.push(`선택형 항목에 보기가 없어요: ${f.label}`);
      }
      const rules = Array.isArray(t.rules) ? t.rules : [];
      if (t.win && !st.includes(t.win)) errors.push(`성과 단계가 없어요: ${t.win}`);
      if (rules.length > LIMITS.maxRules) errors.push(`규칙은 ${LIMITS.maxRules}개까지예요`);
      for (const r of rules) {
        if (!r || !RULE_ON.includes(r.on)) { errors.push('규칙 종류가 이상해요'); continue; }
        if (!Number.isInteger(r.days)) errors.push(`규칙 날짜 수가 이상해요: ${r.task || r.id}`);
        if (!String(r.task || '').trim()) errors.push('할 일이 없는 규칙이 있어요');
        if (r.on === 'stage' && !st.includes(r.stage)) errors.push(`규칙의 단계가 없어요: ${r.stage}`);
        if (r.on === 'field') {
          const f = fields.find(x => x.key === r.field);
          if (!f) errors.push(`규칙의 항목이 없어요: ${r.field}`);
          else if (f.type !== 'date') errors.push(`날짜 항목에만 규칙을 걸 수 있어요: ${f.label}`);
        }
        if (r.on === 'idle' && r.days <= 0) errors.push('연락 없음 규칙은 1일 이상이어야 해요');
        if (r.on === 'cycle' && !fields.some(x => x.key === r.field && x.type === 'select')) errors.push(`방문 주기 항목이 없어요: ${r.field}`);
      }
      return { ok: errors.length === 0, errors };
    },

    /** 내 템플릿 · 회사 템플릿: 기본 템플릿을 고쳐서 새로 만들기 (검사 통과해야 돌려줌) */
    custom(baseId, changes) {
      const t = Object.assign(Templates.get(baseId), clone(changes || {}), { base: baseId });
      t.id = (changes && changes.id) || `custom-${baseId}`;
      const v = Templates.validate(t);
      if (!v.ok) { const e = new Error(v.errors.join(' · ')); e.errors = v.errors; throw e; }
      return t;
    },

    /** 단계 순서 (없으면 -1) */
    stageIndex(t, stage) { return t.stages.indexOf(stage); },

    /** 다음 단계 이름 (마지막이면 null) */
    nextStage(t, stage) { const i = t.stages.indexOf(stage); return i >= 0 && i < t.stages.length - 1 ? t.stages[i + 1] : null; },

    /** 단계 옮기기 → 바뀐 고객 + 남길 활동 기록. by: 'user' | 'auto' (자동 기록인지 꼭 남김) */
    moveStage(t, customer, toStage, date, by) {
      if (!t.stages.includes(toStage)) throw new Error('없는 단계: ' + toStage);
      if (!isYmd(date)) throw new Error('날짜 형식이 이상해요: ' + date);
      const from = customer.stage || null;
      const next = Object.assign({}, customer, { stage: toStage, stageAt: date, lastActivityAt: date }, (customer.fields || {}).__lost ? { fields: Templates.alive(customer.fields, date) } : {});   // 단계를 옮기면 '안 하기로 함'도 풀림
      const activity = { kind: 'stage', date, from, to: toStage, by: by === 'auto' ? 'auto' : 'user', customerId: customer.id };
      return { customer: next, activity };
    },

    /** 안 하기로 한 고객이 다시 살아남 → 새 fields (이유는 __lostLog 에 남김) (2026-12-30) */
    alive(fields, date) {
      const f = Object.assign({}, fields), x = f.__lost; if (!x) return f;
      f.__lost = null; f.__lostLog = (Array.isArray(f.__lostLog) ? f.__lostLog : []).concat(Object.assign({}, x, { alive: date })).slice(-5);
      return f;
    },

    /** 고객 항목 값 검사 */
    fieldOk(field, value) {
      if (value === undefined || value === null || value === '') return true;   // 비워 두는 건 괜찮음
      if (field.type === 'number') return typeof value === 'number' ? isFinite(value) : /^-?\d+(\.\d+)?$/.test(String(value));
      if (field.type === 'date') return isYmd(value);
      if (field.type === 'select') return (field.options || []).includes(value);
      return typeof value === 'string';
    },

    /**
     * 다시 연락할 일 계산 (축 ② 8번 — 입력 없이 알림 자동 생성)
     * customer: { id, name, stage, stageAt, fields:{}, birthday:'MM-DD'|'YYYY-MM-DD', lastActivityAt, nextContact:{date,task} }
     * 돌려줌: [{ date, task, ruleId, customerId, overdue }] 날짜순. 30일 넘게 지난 건 뺌
     */
    followups(t, customer, today) {
      if (!isYmd(today)) throw new Error('오늘 날짜 형식이 이상해요');
      const out = [];
      const push = (date, r) => { if (isYmd(date)) out.push({ date, task: r.task, ruleId: r.id || r.on, customerId: customer.id }); };
      const lost = (customer.fields || {}).__lost;   // 안 하기로 한 고객: 단계 · 연락 없음 · 방문 주기로 재촉하지 않고 정한 날에만 (2026-12-30)
      for (const r of t.rules || []) {
        if (lost && ['stage', 'idle', 'cycle'].includes(r.on)) continue;
        if (r.on === 'stage' && customer.stage === r.stage && isYmd(customer.stageAt)) push(addDays(customer.stageAt, r.days), r);
        if (r.on === 'field') { const v = (customer.fields || {})[r.field]; if (isYmd(v)) push(addDays(v, r.days), r); }
        if (r.on === 'idle' && isYmd(customer.lastActivityAt)) push(addDays(customer.lastActivityAt, r.days), r);
        if (r.on === 'cycle' && isYmd(customer.lastActivityAt)) {   // 마지막 방문 + 주기 (주기를 안 정한 거래처는 계산 안 함)
          const n = CYCLE[(customer.fields || {})[r.field]];
          if (n) push(addDays(customer.lastActivityAt, n + r.days), r);
        }
        if (r.on === 'birthday' && customer.birthday) {
          const md = String(customer.birthday).slice(-5);
          if (/^\d{2}-\d{2}$/.test(md)) {
            const y = Number(today.slice(0, 4));
            const fix = yy => (md === '02-29' && !isYmd(`${yy}-02-29`) ? `${yy}-02-28` : `${yy}-${md}`);   // 윤년이 아닌 해는 2월 28일
            let d = fix(y);
            if (d < today) d = fix(y + 1);                                    // 올해 생일이 지났으면 내년
            push(addDays(d, r.days), r);
          }
        }
      }
      // 사람이 정한(또는 통화 · 말 한마디에서 나온) 다음 연락
      const nc = customer.nextContact;
      // 보험금 청구를 접수한 날 + 3일 (2026-12-27) — 잡아 둔 다음 약속을 덮지 않게 따로 알림. 그 뒤에 연락했으면 끝난 일로 봄
      const cl = (customer.fields || {}).__claim, sub = cl && isYmd(cl.submit) ? addDays(cl.submit, 3) : null;
      if (sub && !(isYmd(customer.lastActivityAt) && customer.lastActivityAt >= sub) && !(nc && nc.task === CLAIM_TASK)) push(sub, { id: 'claim', task: CLAIM_TASK });
      // 시승 다음 날 · 청약 날짜 하루 전도 같은 방식으로 따로 (2026-12-29) — 예전에 다음 연락으로 넣어 둔 것이 있으면 두 번 알리지 않음
      const cf = customer.fields || {}, after = d => isYmd(customer.lastActivityAt) && customer.lastActivityAt >= d;
      const td = cf.__testDrive && isYmd(cf.__testDrive.date) ? addDays(cf.__testDrive.date, 1) : null;
      if (td && !after(td) && !(nc && nc.task === DRIVE_TASK)) push(td, { id: 'drive', task: DRIVE_TASK });
      for (const [k, l] of PRESALE_DAYS) {
        const v = (cf.__presale || {})[k], task = `${l} 하루 전 안내`;
        if (isYmd(v) && v >= today && !after(addDays(v, -1)) && !(nc && nc.task === task)) push(addDays(v, -1), { id: 'ps-' + k, task });
      }
      // 준 제안서 · 견적서의 답을 확인할 날 (2026-12-30) — 답을 남기거나 그날 뒤에 연락했으면 끝난 일
      for (const p of Array.isArray(cf.__props) ? cf.__props : []) if (p && p.st === 'wait' && isYmd(p.check) && !after(p.check)) push(p.check, { id: 'prop', task: `${p.kind === 'prop' ? '제안' : p.kind === 'quote' ? '견적' : '서류'} 답 확인 (${[...String(p.title || '')].slice(0, 20).join('')})` });
      // 내가 한 약속은 지켰다고 누를 때까지 · 안 하기로 한 고객은 정한 날에 한 번 (2026-12-30)
      for (const v of Array.isArray(cf.__vows) ? cf.__vows : []) if (v && !v.done && isYmd(v.due)) push(v.due, { id: 'vow', task: `내가 한 약속 · ${v.t}` });
      if (lost && isYmd(lost.back) && !after(lost.back)) push(lost.back, { id: 'lost', task: `다시 연락해 보기 (지난번: ${{ price: '가격', time: '시기', other: '다른 곳', need: '필요 없음', quiet: '연락 안 됨' }[lost.why] || '안 하기로 함'})` });
      if (nc && isYmd(nc.date)) out.push({ date: nc.date, task: nc.task || '다시 연락', ruleId: 'next', customerId: customer.id });
      return out
        .map(x => Object.assign(x, { overdue: x.date < today }))
        .filter(x => toDay(today) - toDay(x.date) <= 30)
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    },

    /** 성과로 세는 단계 (없으면 마지막 단계) */
    winStage(t) { return t.win && t.stages.includes(t.win) ? t.win : t.stages[t.stages.length - 1]; },
    /** 고객을 다른 업종으로 옮길 때 단계 맞추기 (2026-12-10)
     *  같은 이름 → 그대로 · 성사 뒤 → 새 업종 성사 뒤 같은 칸 · 성사 전 → 비율대로 (성사 전 칸 안에서) */
    mapStage(from, to, stage) {
      if (to.stages.includes(stage)) return stage;
      const fi = from.stages.indexOf(stage), fw = from.stages.indexOf(this.winStage(from)), tw = to.stages.indexOf(this.winStage(to));
      if (fi < 0) return to.stages[0];
      if (fi >= fw) return to.stages[Math.min(to.stages.length - 1, tw + (fi - fw))];
      return to.stages[Math.max(0, Math.min(tw - 1, Math.round(fi * tw / Math.max(1, fw))))];
    },

    /** 부르는 말 — 화면·AI 브리핑 문장에 씀 */
    word(t, key) { return (t.words && t.words[key]) || ({ customer: '고객님', visit: '방문', honor: '님' })[key] || ''; },

    _date: { addDays, isYmd }, PRESALE_DAYS,
  };

  root.Templates = Templates;
  if (typeof module !== 'undefined') module.exports = Templates;
})(typeof window !== 'undefined' ? window : globalThis);
