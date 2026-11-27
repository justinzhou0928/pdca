import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { ItemForm, type ItemFormInput } from "./ItemForm";
import { Modal } from "./Modal";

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
    <Modal title="新建事项" onClose={onClose} wide>
      <p className="modal__note">先记下要做的事；预期结果、截止与优先级可以稍后补。</p>
      <ItemForm
        submitLabel="创建事项"
        busy={create.isPending}
        error={error}
        onSubmit={(input) => create.mutate(input)}
        onCancel={onClose}
      />
    </Modal>
  );
}