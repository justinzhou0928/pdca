import { useTranslation } from "react-i18next";

/** Owner picker shared by task and recurring-series editing. */
export function TaskOwnerField({
  ownerId,
  members,
  userId,
  userEmail,
  allowUnassigned = true,
  disabled = false,
  onChange,
}: {
  ownerId: string;
  members: Array<{ id: string; userId: string | null; email: string }>;
  userId?: string;
  userEmail?: string;
  allowUnassigned?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <label className="form-field">
      <span className="form-label">{t("work.dialog.fields.owner")}</span>
      <select
        className="form-select"
        value={ownerId}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled={!allowUnassigned}>
          {t("common.unassigned")}
        </option>
        {members.map((member) => (
          <option key={member.id} value={member.userId ?? ""}>
            {member.email}
          </option>
        ))}
        {ownerId && !members.some((member) => member.userId === ownerId) && (
          <option value={ownerId}>{ownerId === userId ? userEmail : ownerId}</option>
        )}
      </select>
    </label>
  );
}
