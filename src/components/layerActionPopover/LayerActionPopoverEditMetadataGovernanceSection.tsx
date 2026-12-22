import { FormField, PanelSection } from '../ui';
import type { LayerActionPopoverMessages } from '../../i18n/messages';
import type { LayerActionPopoverEditMetadataFieldIds } from './layerActionPopoverEditMetadataFieldIds';

export interface LayerActionPopoverEditMetadataGovernanceSectionProps {
  actionMessages: LayerActionPopoverMessages;
  fieldIds: LayerActionPopoverEditMetadataFieldIds;
  bridgeId: string;
  setBridgeId: (v: string) => void;
  isDefaultLayer: boolean;
  setIsDefaultLayer: (v: boolean) => void;
}

export function LayerActionPopoverEditMetadataGovernanceSection(
  props: LayerActionPopoverEditMetadataGovernanceSectionProps,
) {
  const { actionMessages, fieldIds, bridgeId, setBridgeId, isDefaultLayer, setIsDefaultLayer } =
    props;

  return (
    <PanelSection
      className="layer-action-dialog-section"
      title={actionMessages.metadataGovernanceSectionTitle}
    >
      <FormField htmlFor={fieldIds.bridgeId} label={actionMessages.bridgeIdLabel}>
        <input
          id={fieldIds.bridgeId}
          className="input panel-input layer-action-dialog-input"
          placeholder={actionMessages.bridgeIdPlaceholder}
          value={bridgeId}
          onChange={(e) => setBridgeId(e.target.value)}
        />
      </FormField>
      <label
        className="panel-checkbox layer-action-dialog-checkbox-option"
        htmlFor={fieldIds.isDefault}
      >
        <input
          id={fieldIds.isDefault}
          type="checkbox"
          checked={isDefaultLayer}
          onChange={(e) => setIsDefaultLayer(e.target.checked)}
        />
        <span>{actionMessages.isDefaultLabel}</span>
      </label>
    </PanelSection>
  );
}
