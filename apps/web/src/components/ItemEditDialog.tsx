import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Item } from "@pdca/shared";
import { ApiError, api } from "../api/client";
import { invalidateItemViews } from "../lib/cache";
import { ItemForm, type ItemFormInput } from "./ItemForm";
import { Modal } from "./Modal";

export function ItemEditDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (input: ItemFormInput) => api.updateItem(item.id, input),
    onSuccess: () => {
      invalidateItemViews(queryClient, item.id);
      onClose();
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "保存失败，请重试");
    },
  });

  return (
    <Modal title="编辑事项" onClose={onClose} wide>
      <ItemForm
        initial={item}
        submitLabel="保存更改"
        busy={update.isPending}
        error={error}
        onSubmit={(input) => update.mutate(input)}
        onCancel={onClose}
      />
    </Modal>
  );
}