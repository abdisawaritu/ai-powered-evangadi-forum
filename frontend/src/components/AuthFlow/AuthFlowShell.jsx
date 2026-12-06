/**
 * AuthFlowShell: the page frame shared by the verify-email, forgot-password and
 * reset-password pages. `status` picks the round icon above the title:
 * "busy" (spinner), "ok" or "bad". Messages that appear later belong in
 * <StatusMessage> so screen readers announce them.
 */
import { Link } from 'react-router-dom';
import { CircleCheck, LoaderCircle, MessageSquare, TriangleAlert } from 'lucide-react';
import flow from './AuthFlow.module.css';

const ICONS = {
  busy: { Icon: LoaderCircle, className: flow['statusIcon--busy'], spin: true },
  ok: { Icon: CircleCheck, className: flow['statusIcon--ok'], spin: false },
  bad: { Icon: TriangleAlert, className: flow['statusIcon--bad'], spin: false },
};

export default function AuthFlowShell({ title, subtitle, status = null, children, footer = null }) {
  const icon = status ? ICONS[status] : null;

  return (
    <main className={flow.flow}>
      <div className={flow.card}>
        <Link to='/' className={flow.brand}>
          <span className={flow.brandMark} aria-hidden>
            <MessageSquare size={18} />
          </span>
          Evangadi Forum
        </Link>

        {icon && (
          <div className={`${flow.statusIcon} ${icon.className}`} aria-hidden>
            <icon.Icon size={24} className={icon.spin ? flow.spin : undefined} />
          </div>
        )}

        <h1 className={flow.title}>{title}</h1>
        {subtitle && <p className={`${flow.hint} ${flow.subtitle}`}>{subtitle}</p>}

        <div className={flow.body}>{children}</div>

        {footer && <p className={flow.footer}>{footer}</p>}
      </div>
    </main>
  );
}

/** A message the screen reader announces when it appears (kind: "error" | "success" | "info"). */
export function StatusMessage({ kind = 'info', children }) {
  if (!children) return null;
  const role = kind === 'error' ? 'alert' : 'status';
  return (
    <div role={role} className={flow[`message--${kind}`]}>
      {children}
    </div>
  );
}
