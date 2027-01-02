# 외교관 학습 아카이브

외교관후보자 제2차시험 대비 국제정치학·국제법·경제학·학제통합논술 학습자료와 기출 서술형 해설을 모아 둔 정적 웹사이트입니다.

## 주요 메뉴

- [학습 아카이브](https://ikenberrymet-star.github.io/diplomat-study-archive/) — 이론·판례·기출 검색 및 개인 메모
- [전체 기출 서술형 답안집](https://ikenberrymet-star.github.io/diplomat-study-archive/exam-answerbook.html) — 2020–2026년 기출 75개 대문항·198개 소문항, 연도·과목 검색 및 인쇄/PDF 저장
- [소문항 검증 현황표](https://ikenberrymet-star.github.io/diplomat-study-archive/exam-review.html) — 원문 미확인 표시, 점수 일치 여부, 근거·그래프 보유량 및 CSV 내보내기
- [2026 국제법 조약·판례 보충](https://ikenberrymet-star.github.io/diplomat-study-archive/international-law-2026-primary-sources.html)
- [2026 경제학 제1문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q1-effort.html), [제2문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q2-seigniorage.html), [제3문](https://ikenberrymet-star.github.io/diplomat-study-archive/economics-2026-q3-portfolio.html)
- [전체 품질 점검 보고서](EXAM_QUALITY_AUDIT.md)

## 자료의 범위 및 검증 한계

현재 `archive.json`에는 **75개 대문항, 198개 소문항의 본문·목차가 등록**되어 있습니다. 등록 여부는 내용의 정확성·공식 원문 대조 완료를 뜻하지 않습니다. **69개 소문항에는 원문 확인 필요 표시가 있으며**, 문제지의 문장·제시문·배점과 원전의 해석을 별도로 대조해야 합니다. 기존 사용자가 제공한 원본 문제지가 현재 웹 저장소에는 포함되어 있지 않습니다.

전체 소문항에 대해 형식상 자료 구조·소문항 점수 합계·목차 존재·근거 URL·그래프 좌표를 자동 확인합니다. 법적 조항·판례의 실질적 정확성이나 경제학 계산의 적합성 등은 이 검사만으로 입증할 수 없습니다. 공식 기출 원문·출제기관 공식 채점기준을 대신하지 않습니다.

## 로컬 실행

`index.html`을 직접 파일로 여는 대신, 디렉터리에서 HTTP 정적 서버를 실행하세요.

```bash
python -m http.server 8000
```

웹브라우저에서 `http://localhost:8000`으로 접속합니다.

## 데이터 검사

```bash
python scripts/validate_archive.py
node --check app.js
```

GitHub Actions `.github/workflows/validate_archive.yml`도 아카이브 JSON 및 프런트엔드 자바스크립트 문법을 자동 검사하도록 구성했습니다.

## 출처 안내

기출문제 원본은 [국가공무원 채용시스템 서술형 문제 게시판](https://gongmuwon.gosi.kr/oprut/EvmArDescriptionPrblmLst.do)을 우선 확인합니다. 국제법은 UN, ICJ, ILC, UNOOSA, WTO 등 공식 자료와 조약·판결 원문을, 국제정치학은 학술 저작과 논문을, 경제학은 해당 문제에 명시된 함수·제약·표준 모형을 근거로 대조해야 합니다. 자체 작성 답안·논리적 추론은 원전의 확정적 주장과 구별합니다.

학습 목적으로 정리한 비공식 사이트이며 외교부·국립외교원·인사혁신처와 공식적으로 연계되어 있지 않습니다.
