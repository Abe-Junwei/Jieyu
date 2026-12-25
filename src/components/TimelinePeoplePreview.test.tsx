// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it } from 'vitest';
import { TimelinePeoplePreview } from './TimelinePeoplePreview';

afterEach(cleanup);

it('shows the people preview when the card is already focused at mount', () => {
  const cardRef = createRef<HTMLDivElement>();
  const host = document.createElement('div');
  host.className = 'desktop-tx-workspace';
  const card = document.createElement('div');
  card.tabIndex = 0;
  host.append(card);
  document.body.append(host);
  card.focus();
  cardRef.current = card;
  render(
    <TimelinePeoplePreview
      cardRef={cardRef}
      locale="en-US"
      speaker="Ada"
      recipientLabel="Ada"
      onOpenRecord={() => {}}
      people={{
        speaker: { name: 'Ada', code: 'P001' },
        recipients: [{ name: 'Ada', code: 'P001' }],
        openSpeaker: () => {},
      }}
      text="two"
    />,
  );
  expect(document.querySelector('.desktop-tx-people-preview')).not.toBeNull();
  host.remove();
});
