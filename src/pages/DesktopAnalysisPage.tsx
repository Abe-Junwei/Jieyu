import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopPageHeader } from '../components/ui/DesktopPageHeader';
import { useState } from 'react';
import { DesktopClosedProject, DesktopNoUnits } from './DesktopReadEmpty';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopProjectReadSelection } from './DesktopProjectReadSelection';
import { t, tf, useLocale } from '../i18n';
import { useDesktopAnalysisReview } from './useDesktopAnalysisReview';
import { useDesktopProjectReadController } from './useDesktopProjectReadController';
import { DesktopScopeNote } from './DesktopScopeNote';
import '../styles/pages/desktop-project-read.css';

export function DesktopAnalysisPage({ host }: { host: DesktopReadHost }) {
  const locale = useLocale();
  const read = useDesktopProjectReadController(host, false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const review = useDesktopAnalysisReview(host, read.sessionId, selectedId);
  const selected = read.model?.units.find((unit) => unit.id === selectedId);

  return (
    <section className="desktop-project-read">
      <DesktopPageHeader title={t(locale, 'workspace.analysis.title')} />
      {read.sessionId === null ? <DesktopClosedProject /> : null}
      {read.error || review.error ? (
        <PanelFeedback level="error" role="alert">
          {read.error || review.error}
        </PanelFeedback>
      ) : null}
      {read.model === null && read.sessionId !== null && !read.error ? (
        <p>{t(locale, 'workspace.analysis.loading')}</p>
      ) : null}
      {read.model === null ? null : (
        <>
          <DesktopProjectReadSelection
            model={read.model}
            selectedId={selectedId}
            onManuscript={(id) => {
              setSelectedId(null);
              read.selectManuscript(id);
            }}
            onUnit={(id) => {
              setSelectedId(id);
            }}
          />
          {read.model.units.length === 0 ? (
            <DesktopNoUnits
              hasManuscripts={read.model.manuscripts.length > 0}
              pendingOrFailed={read.selectionPending || Boolean(read.error || review.error)}
            />
          ) : null}
          {selected === undefined || review.view === null ? null : (
            <div className="desktop-project-read-units desktop-project-read-details">
              <p>
                {review.view.nodes.length === 0
                  ? t(locale, 'workspace.analysis.noGraph')
                  : tf(locale, 'workspace.analysis.currentLabels', {
                      labels: review.view.nodes.map((node) => node.label).join(' '),
                    })}
              </p>
              {read.sessionId === null
                ? null
                : review.view.nodes.map((node) => (
                    <DesktopScopeNote
                      key={node.id}
                      sessionId={read.sessionId ?? ''}
                      desktopCall={host.desktopCall}
                      scope={{ kind: 'analysis_node', unitId: selected.id, nodeId: node.id }}
                      label={`${t(locale, 'app.desktopRead.analysisNote')}: ${node.label}`}
                      saveLabel={`${t(locale, 'app.desktopRead.saveAnalysisNote')}: ${node.label}`}
                    />
                  ))}
              {review.candidates.length === 0 ? (
                <p>{t(locale, 'workspace.analysis.emptyCandidates')}</p>
              ) : null}
              {review.candidates.map((candidate) => {
                const name = `${t(
                  locale,
                  candidate.action === 'accept'
                    ? 'workspace.analysis.accept'
                    : 'workspace.analysis.restore',
                )}: ${candidate.label}`;
                return (
                  <PanelButton
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      if (candidate.action === 'accept') review.accept(candidate.id);
                      else review.restore(candidate.id);
                    }}
                  >
                    {name}
                  </PanelButton>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
