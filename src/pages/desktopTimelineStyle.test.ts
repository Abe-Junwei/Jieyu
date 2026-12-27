import { expect, it } from 'vitest';
import { projectedCardStyle } from './desktopTimelineStyle';
import { desktopSegmentFrame } from './desktopTranscriptionEdgeView';

it('insets only the visible text of a segment crossing zero, preserving its timing and layer font', () => {
  const unit = { id: 'two', text: 'two', startTime: -0.1, endTime: 0.3 };
  const style = { fontSize: '18px' };
  expect(projectedCardStyle(style, unit, 0)).toEqual({
    layerStyle: { fontSize: '18px', '--tx-before-zero': '25%' },
  });
  expect(projectedCardStyle(style, unit, 500)).toEqual({
    layerStyle: { fontSize: '18px', '--tx-before-zero': '50px' },
  });
  expect(desktopSegmentFrame(unit, 1, 1, 2, 500)).toEqual({ left: -50, width: 200 });
  expect(projectedCardStyle(style, { startTime: -0.5, endTime: 0 }, 500)).toEqual({
    layerStyle: style,
  });
  expect(projectedCardStyle(undefined, { startTime: 0, endTime: 0.4 }, 500)).toEqual({});
});
