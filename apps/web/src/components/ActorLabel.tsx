import { Tooltip, Typography } from "antd";
import type { Actor } from "@pdca/shared";

interface Props {
  actor: Actor | null;
  prefix?: string;
}

export function ActorLabel({ actor, prefix }: Props) {
  if (!actor) {
    return <Typography.Text type="secondary">未记录操作者</Typography.Text>;
  }
  return (
    <Tooltip title={actor.email}>
      <Typography.Text type="secondary">
        {prefix}
        {actor.name}
      </Typography.Text>
    </Tooltip>
  );
}