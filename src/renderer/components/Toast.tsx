import React from 'react';
import { Icon } from './Icon';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'error';
  text: string;
}

export const ToastStack: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-item">
          <span
            style={{
              color:
                t.type === 'success'
                  ? 'var(--success)'
                  : t.type === 'error'
                    ? 'var(--danger)'
                    : 'var(--accent)',
              display: 'inline-flex',
            }}
          >
            <Icon
              name={t.type === 'success' ? 'check-circle' : t.type === 'error' ? 'alert' : 'sparkles'}
              size={16}
            />
          </span>
          <span style={{ flex: 1 }}>{t.text}</span>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ width: 22, height: 22, padding: 2 }}
            onClick={() => onDismiss(t.id)}
            aria-label="关闭通知"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
};
