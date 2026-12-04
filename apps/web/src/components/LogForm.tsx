import { App, Button, DatePicker, Form, Input, InputNumber } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";

type Values = { content: string; when: Dayjs; minutes?: number | null };

/** 执行记录表单：Ant Design Form，提交后刷新事项缓存。 */
export function LogForm({ itemId }: { itemId: number }) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Values>();

  const mutation = useMutation({
    mutationFn: (values: Values) =>
      api.addLog(itemId, {
        content: values.content.trim(),
        minutes: values.minutes ?? null,
        createdAt: values.when.valueOf(),
      }),
    onSuccess: () => {
      form.resetFields();
      form.setFieldValue("when", dayjs());
      invalidateItemViews(queryClient, itemId);
      void message.success("已添加记录");
    },
    onError: (error) => {
      void message.error(error instanceof ApiError ? error.message : "记录失败，请重试");
    },
  });

  return (
    <Form
      form={form}
      layout="vertical"
      className="log-form"
      initialValues={{ when: dayjs() }}
      onFinish={(values) => mutation.mutate(values)}
    >
      <Form.Item
        name="content"
        label="执行记录"
        rules={[{ required: true, message: "执行记录不能为空" }]}
      >
        <Input.TextArea rows={4} placeholder="记录执行内容与进展" />
      </Form.Item>
      <div className="log-form__foot">
        <Form.Item name="when" noStyle>
          <DatePicker
            showTime={{ format: "HH:mm" }}
            format="YYYY-MM-DD HH:mm"
            disabledDate={(current) => current && current.valueOf() > Date.now()}
            placeholder="执行时间"
            style={{ width: 176 }}
          />
        </Form.Item>
        <Form.Item name="minutes" noStyle>
          <InputNumber min={0} max={1440} placeholder="用时（分钟）" style={{ width: 120 }} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={mutation.isPending}>
          添加记录
        </Button>
      </div>
    </Form>
  );
}
