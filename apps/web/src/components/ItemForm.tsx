import { Alert, Button, Collapse, DatePicker, Flex, Form, Input, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { Priority } from "@pdca/shared";
import { PRIORITY_TEXT } from "../lib/labels";

export interface ItemFormInput {
  title: string;
  goal: string | null;
  priority: Priority;
  dueAt: number | null;
  tags: string[];
}

interface ItemFormProps {
  initial?: {
    title?: string;
    goal?: string | null;
    priority?: Priority;
    dueAt?: number | null;
    tags?: string[];
  };
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  compact?: boolean;
  onSubmit: (input: ItemFormInput) => void;
  onCancel: () => void;
}

type Values = {
  title: string;
  goal?: string;
  priority: Priority;
  due?: Dayjs | null;
  tags?: string;
};

/** 新建与编辑共用一套字段，避免两处校验/日期口径慢慢分叉。 */
export function ItemForm({
  initial,
  submitLabel,
  busy = false,
  error,
  compact = false,
  onSubmit,
  onCancel,
}: ItemFormProps) {
  const [form] = Form.useForm<Values>();

  function handleFinish(values: Values): void {
    const tagList = (values.tags ?? "")
      .split(/[,，、\s]+/)
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);

    onSubmit({
      title: values.title.trim(),
      goal: values.goal?.trim() ? values.goal.trim() : null,
      priority: values.priority,
      dueAt: values.due ? values.due.endOf("day").valueOf() : null,
      tags: tagList,
    });
  }

  const fields = (
    <>
      <Form.Item name="goal" label="整体完成标准">
        <Input.TextArea rows={2} placeholder="一句话预期，检查时用来对照（可选）" />
      </Form.Item>
      <Form.Item name="due" label="截止">
        <DatePicker style={{ width: "100%" }} placeholder="选择日期" />
      </Form.Item>
      <Form.Item name="priority" label="优先级">
        <Select
          options={([1, 2, 3] as const).map((value) => ({
            value,
            label: PRIORITY_TEXT[value],
          }))}
        />
      </Form.Item>
      <Form.Item name="tags" label="标签">
        <Input placeholder="空格或逗号分隔（可选）" autoComplete="off" />
      </Form.Item>
    </>
  );

  return (
    <Form<Values>
      form={form}
      layout="vertical"
      className="item-form"
      initialValues={{
        title: initial?.title ?? "",
        goal: initial?.goal ?? "",
        priority: initial?.priority ?? 2,
        due: initial?.dueAt ? dayjs(initial.dueAt) : null,
        tags: (initial?.tags ?? []).join(" "),
      }}
      onFinish={handleFinish}
    >
      <Form.Item
        name="title"
        label="标题"
        rules={[{ required: true, whitespace: true, message: "标题不能为空" }]}
      >
        <Input placeholder="这件事要达成什么" autoComplete="off" autoFocus />
      </Form.Item>

      {compact ? (
        <Collapse
          ghost
          size="small"
          items={[
            {
              key: "more",
              label: "更多设置（整体完成标准、截止、优先级、标签）",
              children: fields,
            },
          ]}
        />
      ) : (
        fields
      )}

      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}

      <Flex justify="flex-end" gap={8}>
        <Button onClick={onCancel}>取消</Button>
        <Button type="primary" htmlType="submit" loading={busy}>
          {submitLabel}
        </Button>
      </Flex>
    </Form>
  );
}