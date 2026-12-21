import { createContext, useContext } from 'react';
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

type Props = {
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
  className = '',
  copy,
  copyScene = scene,
  variant,
}: Props) {
  const enabled = useQingEmpty();
  const locale = useLocale();
  if (!enabled) return null;
  const illustration = (
    <img
      className={`qing-empty-art ${copy ? '' : className}`}
      data-qing-empty={scene}
      src={art[`../assets/qing-empty/${scene}.svg`]}
      alt=""
      aria-hidden="true"
      width={width}
      height={Math.round((width * 230) / 360)}
    />
  );
  if (!copy) return illustration;
  const key = variant === 'people' ? 'peopleSearch' : (variant ?? copyScene);
  return (
    <div className={`qing-empty ${className}`}>
      {illustration}
      <div className="qing-empty-title">{t(locale, `app.qingEmpty.${key}.title`)}</div>
      <div className="qing-empty-hint">{t(locale, `app.qingEmpty.${key}.hint`)}</div>
    </div>
  );
}
