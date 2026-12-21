import { createContext, useContext, type ReactNode } from 'react';
import { t, useLocale } from '../i18n';
import '../styles/components/qing-empty.css';

export const QingEmptyContext = createContext(false);
export function useQingEmpty() {
  return useContext(QingEmptyContext);
}

const widths = {
  welcome: 240,
  project: 224,
  assets: 192,
  search: 176,
  trash: 180,
  backup: 180,
  missing: 96,
  transcript: 200,
  recording: 180,
  layers: 172,
  segments: 180,
  dictionary: 180,
  orthography: 160,
  bridge: 176,
  people: 184,
  closed: 180,
};
type Scene = keyof typeof widths;
const art = import.meta.glob<string>('../assets/qing-empty/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
});

// Both palettes share the copy, actions and title anchor. Only Qing mounts the SVG.
export function QingEmptyLayout({
  art,
  title,
  hint,
  children,
  className = '',
}: {
  art: ReactNode;
  title: string;
  hint?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`qing-empty ${className}`}>
      <div className="qing-empty-grid">
        <div className="qing-empty-picture">{art}</div>
        <h2 className="qing-empty-title">{title}</h2>
        <div className="qing-empty-details">
          {hint && <div className="qing-empty-hint">{hint}</div>}
          {children && <div className="qing-empty-actions">{children}</div>}
        </div>
      </div>
    </div>
  );
}

type Props = {
  children?: ReactNode;
  scene: Scene;
  width?: number;
  className?: string;
  copy?: boolean;
  copyScene?: Scene;
  variant?: 'people' | 'generic' | 'manuscripts' | 'narrow' | 'catalog' | 'text' | undefined;
};

export function QingEmpty({
  scene,
  width = widths[scene],
  children,
  className = '',
  copy,
  copyScene = scene,
  variant,
}: Props) {
  const enabled = useQingEmpty();
  const locale = useLocale();
  const illustration = enabled ? (
    <img
      className={`qing-empty-art ${copy ? '' : className}`}
      data-qing-empty={scene}
      src={art[`../assets/qing-empty/${scene}.svg`]}
      alt=""
      aria-hidden="true"
      width={width}
      height={Math.round((width * 230) / 360)}
    />
  ) : null;
  if (!copy) return illustration;
  const key = variant === 'people' ? 'peopleSearch' : (variant ?? copyScene);
  return (
    <QingEmptyLayout
      art={illustration}
      className={className}
      title={t(locale, `app.qingEmpty.${key}.title`)}
      hint={t(locale, `app.qingEmpty.${key}.hint`)}
    >
      {children}
    </QingEmptyLayout>
  );
}
