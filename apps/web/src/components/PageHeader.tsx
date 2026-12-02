interface PageHeaderProps {
  title: string;
  note: string;
  onQuickAdd: () => void;
}

/** 页面级头部：标题/说明与高频动作同一行，账号仍留在全局工具条。 */
export function PageHeader({ title, note, onQuickAdd }: PageHeaderProps) {
  return (
    <header className="page-head page-head--main">
      <div className="page-head__text">
        <p className="page-head__eyebrow">工作台 / {title}</p>
        <h1 className="page__title">{title}</h1>
        <p className="page__note">{note}</p>
      </div>
      <div className="page-head__actions">
        <button
          type="button"
          className="btn btn--solid btn--sm quick-add"
          onClick={onQuickAdd}
          aria-keyshortcuts="N"
          title="新建事项（快捷键 N）"
        >
          <span>＋ 新建事项</span>
          <kbd aria-hidden="true">N</kbd>
        </button>
      </div>
    </header>
  );
}