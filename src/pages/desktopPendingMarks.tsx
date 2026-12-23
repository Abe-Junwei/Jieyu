import { TimelineSegmentLanguageReviews } from '../components/TimelineSegmentLanguages';
import { TimelineAcceptabilityMark } from '../components/TimelineSegmentRecordMarks';
import { TimelineBadges } from '../components/TimelineBadges';
import {
  TimelineSegmentForms,
  TimelineSegmentFormReviews,
} from '../components/TimelineSegmentForms';
import type { TranscriptionMetadata } from './desktopTranscriptionMetadataTypes';
import type { Locale } from '../i18n';
import type { ReactNode } from 'react';

export function pendingMarks(locale: Locale) {
  function renderLanguageReview(form: ReturnType<TranscriptionMetadata['paint']> | undefined) {
    return (
      <TimelineSegmentLanguageReviews
        ranges={form?.languageRanges}
        locale={locale}
        onOpen={form?.onOpenLanguages}
      />
    );
  }
  function renderBadges(form: ReturnType<TranscriptionMetadata['paint']> | undefined) {
    return (
      form && (
        <>
          <TimelineSegmentFormReviews
            ranges={form?.formRanges ?? []}
            locale={locale}
            onOpen={form?.onOpenForm}
          />
          <TimelineBadges
            locale={locale}
            {...(form.selfCertainty ? { selfCertainty: form.selfCertainty } : {})}
            noteCount={form.noteCount}
            onNoteClick={form.onNoteClick}
            noteClassName="timeline-segment-inline-note"
            wrapperClassName="timeline-segment-inline-badges"
          />
        </>
      )
    );
  }
  function renderBody(
    form: ReturnType<TranscriptionMetadata['paint']> | undefined,
    text: string,
    fallback: ReactNode,
  ) {
    return (
      <>
        <TimelineAcceptabilityMark locale={locale} mark={form?.grammarMark} />
        {form?.languageRanges?.length || (form?.onOpenForm && form.formRanges?.length) ? (
          <TimelineSegmentForms
            text={text}
            ranges={form?.formRanges ?? []}
            languageRanges={form?.languageRanges}
            locale={locale}
            onOpen={form?.onOpenForm}
            embedded
          />
        ) : (
          text || fallback
        )}
      </>
    );
  }
  return { renderLanguageReview, renderBadges, renderBody };
}
