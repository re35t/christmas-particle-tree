import React, { useRef, useState } from "react";
import { useReplies } from "./backend";

const dateTime = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});

export default function ReplyThread({ ornamentId }) {
  const { rows, count, loading, error, retry, reply } = useReplies(ornamentId);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const busy = useRef(false);
  async function send(event) {
    event.preventDefault();
    if (busy.current || !draft.trim()) return;
    busy.current = true;
    setSending(true);
    setSendError("");
    try {
      await reply(draft);
      setDraft("");
    } catch (error) {
      setSendError(error.message || "回复发送失败，请重试");
    } finally {
      busy.current = false;
      setSending(false);
    }
  }
  return (
    <details className="reply-thread">
      <summary className="reply-toggle">
        <span>回复{count === null ? "" : " · " + count}</span>
        <span className="reply-toggle-hint"><span className="reply-expand">展开</span><span className="reply-collapse">收起</span> <i aria-hidden="true" /></span>
      </summary>
      <div className="reply-content">
        {loading ? <p className="reply-muted">正在加载回复…</p> : error ? (
          <p className="reply-muted" role="alert">{error} <button type="button" className="reply-retry" onClick={retry}>重试</button></p>
        ) : rows.length === 0 ? <p className="reply-muted">还没有回复，送出第一份祝福吧。</p> : (
          <>
            {count > rows.length && <p className="reply-muted">显示最新 {rows.length} 条回复</p>}
            <ol className="reply-list" aria-label="已有回复">
              {rows.map((r) => (
                <li key={r.id}>
                  <div className="reply-line"><span>匿名访客</span><time dateTime={r.created_at}>{dateTime.format(new Date(r.created_at))}</time></div>
                  <p>{r.msg}</p>
                </li>
              ))}
            </ol>
          </>
        )}
        <form className="reply-form" aria-label="回复这份祝福" onSubmit={send}>
          <textarea aria-label="写下回复" placeholder="给这份心愿留一句回复…" maxLength={120} required value={draft} onChange={(e) => setDraft(e.target.value)} disabled={sending} />
          <div className="reply-actions">
            <span className="reply-muted">所有访客可见 · {draft.length}/120</span>
            <button className="gold" type="submit" disabled={sending || !draft.trim()}>{sending ? "发送中…" : "发送回复"}</button>
          </div>
          {sendError && <p className="modal-status is-error" role="alert">{sendError}</p>}
        </form>
      </div>
    </details>
  );
}
