# 토글은 항상 세로 (2026-11-29 확정)

**켜기/끄기 스위치는 언제나 위아래(세로)다. 좌우(가로) 스위치를 새로 만들지 않는다.**

- 모양은 `assets/toggle.css`의 `.psw` 하나만 쓴다 — 세로 알약 16×28px, 손잡이 12px, 켜짐은 로즈 트랙 + 흰 손잡이.
- 쓰는 법: `<button class="psw" type="button" role="switch" aria-checked="true">` (켜짐 `aria-checked="true"`, 꺼짐 `false`).
- 손잡이를 따로 잡아 끄는 곳(설정 시트 손잡이 등)은 `.psw.has-knob` 안에 `<span class="psw-knob">`을 넣는다.
- 예외: `모바일/PC` 화면 전환 스위치(`.vws`)는 두 글자 라벨이 붙은 선택 스위치라 가로 모양을 그대로 둔다(토글이 아님).
- 점검: `python3 tools/check_switch_direction.py` — 통과해야 배포한다. (2026-11-29, "설정 닫기가 좌우로 되어 있다"는 지적이 세 번 반복되어 남긴 규칙)
