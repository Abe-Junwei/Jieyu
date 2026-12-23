import { FormField } from '../components/ui/FormField';
import { t, tf, type Locale } from '../i18n';
import type { MergeRecordChoice, MergeRecordConflict } from '../app/desktopProjectReadPageAccess';
import { layerLabel } from './DesktopTranscriptionLayerRows';

const fieldLabels = {
  ungrammatical: 'app.desktopTranscription.recordGrammar',
  actualForm: 'workspace.annotation.actualForm',
  targetForm: 'workspace.annotation.targetForm',
} as const;

interface Names {
  locale: Locale;
  layerNames: Record<string, Record<string, string>>;
  disabled: boolean;
}
function fieldLabel(
  { locale, layerNames }: Names,
  item: Pick<MergeRecordConflict, 'field' | 'layerId'>,
) {
  const scope =
    item.layerId === null
      ? t(locale, 'app.desktopTranscription.recordWholeSegment')
      : layerLabel(layerNames[item.layerId] ?? {}, locale, '');
  return [scope, t(locale, fieldLabels[item.field])].filter(Boolean).join(' · ');
}

export interface MergeRecordSelection {
  source: string;
  replacement: string;
}

export function mergeRecordChoice(
  item: MergeRecordConflict,
  selection?: MergeRecordSelection,
): MergeRecordChoice | null {
  if (!selection?.source) return null;
  const target = { layerId: item.layerId, field: item.field };
  if (item.field === 'ungrammatical')
    return {
      ...target,
      value: selection.source === 'suspect' ? 'suspect' : selection.source === 'yes',
    };
  if (selection.source === 'clear') return { ...target, value: null };
  if (selection.source === 'new')
    return selection.replacement.trim() === '' ? null : { ...target, value: selection.replacement };
  const source = item.sources[Number(selection.source)];
  return source ? { ...target, value: source.value } : null;
}

export function MergeRecordFields(
  props: Names & {
    fields: MergeRecordConflict[];
    values: MergeRecordSelection[];
    setValue: (index: number, value: MergeRecordSelection) => void;
  },
) {
  const { locale } = props;
  if (props.fields.length === 0) return null;
  return (
    <fieldset className="desktop-tx-record-fields" disabled={props.disabled}>
      <legend>{t(locale, 'app.desktopTranscription.unitRecord')}</legend>
      {props.fields.map((item, index) => {
        const selected = props.values[index] ?? { source: '', replacement: '' };
        return (
          <div key={JSON.stringify([item.layerId, item.field])}>
            <FormField label={fieldLabel(props, item)}>
              <select
                value={selected.source}
                onChange={(event) =>
                  props.setValue(index, { ...selected, source: event.target.value })
                }
              >
                <option value="" disabled>
                  {t(locale, 'app.desktopTranscription.recordChoose')}
                </option>
                {item.field === 'ungrammatical' ? (
                  <>
                    <option value="suspect">
                      {t(locale, 'app.desktopTranscription.recordSuspect')}
                    </option>
                    <option value="yes">{t(locale, 'workspace.annotation.ungrammatical')}</option>
                    <option value="no">
                      {t(locale, 'app.desktopTranscription.recordGrammatical')}
                    </option>
                  </>
                ) : (
                  <>
                    {item.sources.map(({ unitId, value }, order) => (
                      <option key={unitId} value={order}>
                        {tf(locale, 'app.desktopTranscription.recordSourceValue', {
                          index: order + 1,
                          value:
                            value === null
                              ? t(locale, 'app.desktopTranscription.recordClear')
                              : String(value),
                        })}
                      </option>
                    ))}
                    <option value="new">
                      {t(locale, 'app.desktopTranscription.recordNewValue')}
                    </option>
                    <option value="clear">
                      {t(locale, 'app.desktopTranscription.recordClear')}
                    </option>
                  </>
                )}
              </select>
            </FormField>
            {selected.source === 'new' ? (
              <FormField label={t(locale, 'app.desktopTranscription.recordNewValue')}>
                <input
                  value={selected.replacement}
                  onChange={(event) =>
                    props.setValue(index, { ...selected, replacement: event.target.value })
                  }
                />
              </FormField>
            ) : null}
          </div>
        );
      })}
    </fieldset>
  );
}
