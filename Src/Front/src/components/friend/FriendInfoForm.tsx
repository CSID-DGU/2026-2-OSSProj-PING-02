import { useState } from "react";
import styled from "styled-components/native";
import { Button } from "@core/ui/button";
import { Checkbox } from "@core/ui/checkbox";
import { ChoiceGroup } from "@core/ui/choice";
import { Input, TextArea } from "@core/ui/field";
import { useToast } from "@core/ui/toast";
import { BirthdateField, type BirthValue } from "@components/auth/ProfileInputs";
import { FRIEND_INFO_COPY as C, RELATION_LABEL } from "@constants/friend";
import type { FriendDetail, FriendInfoPatch, FriendRelation } from "@services";

// 06 친구 E03 상세 기본 정보 · 05 연락 D06 친구 설정 (720px ÷2, 양옆 21)
// 이름(입력) → "이 친구의 연락을 분석해요"(체크) → 관계(pill 칩 4개) → 관계 설명(300자)
// → 전화번호(입력) → 생일(년·월·일) → [기본 정보 저장하기] → "친구에서 삭제하기" (#139 시안)
// - 저장 버튼을 눌러야 저장 (#139, 예전 자동 저장 대신). 바뀐 칸만 보냄. 바꾼 게 없거나 이름이 비었거나
//   생일을 월·일 중 하나만 고르면 누를 수 없음
// - 저장하지 않고 뒤로 가거나 하위 탭을 바꾸면 고친 내용은 버림 (설정 H02 내 정보·캘린더 F02 수정과 같게)
// - "이 친구의 연락을 분석해요"는 계정 설정이라 누르면 바로 반영 (연결 계정 시트와 같음, 저장 버튼과 따로)
// - 화면이 다시 읽혀도(#136) 입력칸은 처음 값만 받아서 쓰던 글자는 그대로
// TODO(Figma 스타일 확인): 칸 제목 약 13 → bodySmall 13/19

const RELATION_OPTIONS = (
  Object.keys(RELATION_LABEL) as FriendRelation[]
).map(value => ({ value, label: RELATION_LABEL[value] }));

interface FriendInfoFormProps {
  detail: FriendDetail;
  onSave: (patch: FriendInfoPatch) => Promise<void>;
  onToggleAnalysis: (on: boolean) => void;
  // "친구에서 삭제하기" (확인 팝업은 부르는 쪽)
  onRemove: () => void;
}

interface Draft {
  name: string;
  relation?: FriendRelation;
  memo: string;
  phone: string;
  birth: BirthValue;
}

const pad = (n: number) => String(n).padStart(2, "0");

const draftOf = ({ person }: FriendDetail): Draft => {
  const [month, day] = (person.birthday ?? "").split("-").map(Number);
  return {
    name: person.displayName,
    relation: person.relation,
    memo: person.memo ?? "",
    phone: person.phone ?? "",
    birth: {
      ...(person.birthYear ? { year: person.birthYear } : {}),
      ...(month && day ? { month, day } : {}),
    },
  };
};

// 생일은 월·일을 함께 골라야 함 (해는 몰라도 됨). 아무것도 안 골랐으면 생일 없음
const birthdayOf = ({ year, month, day }: BirthValue) => {
  if (!month && !day && !year) return { ok: true, birthday: "", birthYear: null };
  if (!month || !day) return { ok: false, birthday: "", birthYear: null };
  return { ok: true, birthday: `${pad(month)}-${pad(day)}`, birthYear: year ?? null };
};

// 저장해 둔 값(before)과 지금 입력(now)에서 바뀐 칸만
const patchOf = (before: Draft, now: Draft): FriendInfoPatch => {
  const patch: FriendInfoPatch = {};
  const name = now.name.trim();
  if (name && name !== before.name) patch.displayName = name;
  if (now.relation && now.relation !== before.relation) patch.relation = now.relation;
  if (now.memo !== before.memo) patch.memo = now.memo;
  if (now.phone.trim() !== before.phone.trim()) patch.phone = now.phone.trim();
  const prev = birthdayOf(before.birth);
  const next = birthdayOf(now.birth);
  if (next.ok && next.birthday !== prev.birthday) patch.birthday = next.birthday;
  if (next.ok && next.birthYear !== prev.birthYear) patch.birthYear = next.birthYear;
  return patch;
};

const FriendInfoForm = ({
  detail,
  onSave,
  onToggleAnalysis,
  onRemove,
}: FriendInfoFormProps) => {
  const toast = useToast();
  const { accounts, analysisOff } = detail;
  // 마지막으로 저장한 값 (저장하면 지금 입력으로 바뀜)
  const [saved, setSaved] = useState(() => draftOf(detail));
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);

  const set = (patch: Partial<Draft>) => setDraft(d => ({ ...d, ...patch }));
  const birthOk = birthdayOf(draft.birth).ok;
  const patch = patchOf(saved, draft);
  const canSave =
    !saving && birthOk && draft.name.trim().length > 0 && Object.keys(patch).length > 0;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave(patch);
      setSaved(draft);
      toast.show(C.saved);
    } catch {
      toast.show(C.saveFailed, { icon: "error" });
    } finally {
      setSaving(false);
    }
  };

  const analysisOn = accounts.length > 0 && analysisOff.length === 0;

  return (
    <Form>
      <Field>
        <FieldLabel>이름</FieldLabel>
        <Input
          value={draft.name}
          onChangeText={name => set({ name })}
          accessibilityLabel="이름"
          returnKeyType="done"
        />
      </Field>

      <CheckLine>
        <Checkbox
          checked={analysisOn}
          onChange={onToggleAnalysis}
          label="이 친구의 연락을 분석해요"
        />
      </CheckLine>

      <Field>
        <FieldLabel>관계</FieldLabel>
        <ChoiceGroup
          shape="pill"
          options={RELATION_OPTIONS}
          value={draft.relation}
          onChange={relation => set({ relation })}
        />
      </Field>

      <Field>
        <FieldLabel>관계 설명</FieldLabel>
        <TextArea
          value={draft.memo}
          onChangeText={memo => set({ memo })}
          maxLength={300}
          minHeight={123}
          accessibilityLabel="관계 설명"
        />
      </Field>

      <Field>
        <FieldLabel>전화번호</FieldLabel>
        <Input
          value={draft.phone}
          onChangeText={phone => set({ phone })}
          placeholder={C.phonePlaceholder}
          keyboardType="phone-pad"
          accessibilityLabel="전화번호"
        />
      </Field>

      <Field>
        <FieldLabel>생일</FieldLabel>
        <BirthdateField
          hideLabel
          value={draft.birth}
          onChange={birth => set({ birth })}
          error={birthOk ? undefined : C.birthIncomplete}
        />
      </Field>

      <Actions>
        <Button
          variant="primary"
          fullWidth
          onPress={save}
          disabled={!canSave}
          accessibilityState={{ disabled: !canSave, busy: saving }}
        >
          {C.save}
        </Button>
        {/* TODO(Figma 스타일 확인): 텍스트 버튼 글자는 가장 가까운 bodySmall 13/19 */}
        <Button variant="text" typo="bodySmall" onPress={onRemove}>
          {C.remove}
        </Button>
      </Actions>
    </Form>
  );
};

// 하위 탭 아래 약 14 · 칸 사이 약 14
const Form = styled.View`
  padding: 14px 21px 24px;
  gap: 14px;
`;

// 칸 제목 → 6 → 입력
const Field = styled.View`
  gap: 6px;
`;

const FieldLabel = styled.Text`
  ${({ theme }) => theme.fonts.bodySmall};
  color: ${({ theme }) => theme.colors.textSecondary};
`;

const CheckLine = styled.View`
  margin-top: -1px;
`;

// 생일 아래 버튼 · 그 아래 텍스트 버튼
const Actions = styled.View`
  margin-top: 10px;
  gap: 4px;
  align-items: center;
`;

export default FriendInfoForm;
