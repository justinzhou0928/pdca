import { useState } from "react";
import { Modal, Typography } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { ItemForm, type ItemFormInput } from "./ItemForm";

export function QuickAddDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (input: ItemFormInput) => api.createItem(input),
    onSuccess: async () => {
      setError(null);
      // 首屏列表请求可能还在途；先取消，再失效，避免拿回插入前快照。
      await queryClient.cancelQueries({ queryKey: ["items"] });
      invalidateItemViews(queryClient);
      onClose();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "创建失败，请重试");
    },
  });

  return (
    <Modal open title="新建事项" footer={null} onCancel={onClose} width={520} destroyOnClose>
      <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
        先记下标题。整体完成标准、截止、优先级和标签都在“更多设置”里。
      </Typography.Paragraph>
      <ItemForm
        compact
        submitLabel="创建事项"
        busy={create.isPending}
        error={error}
        onSubmit={(input) => create.mutate(input)}
        onCancel={onClose}
      />
    </Modal>
  );
}