import { Component, type RefObject } from 'react';
import { canMove, move } from '../../hooks/ui/desktopMotion';
import { exitCopy } from '../../hooks/ui/motionExit';

type Props = {
  root: RefObject<HTMLElement | null>;
  selector: string;
  order: string;
  scope?: string;
  timeline?: boolean;
  animateExit?: boolean;
  view?: string;
};
const running = new WeakMap<HTMLElement, Animation>();
function read(root: HTMLElement, selector: string, captureOpacity = false) {
  const nodes = root.querySelectorAll<HTMLElement>(selector);
  if (nodes.length > 120) return null;
  const bounds = root.getBoundingClientRect();
  return Array.from(nodes, (node) => ({
    node,
    rect: node.getBoundingClientRect(),
    opacity:
      captureOpacity && running.get(node)?.playState === 'running'
        ? Number(getComputedStyle(node).opacity)
        : 1,
  })).filter(({ rect }) => rect.height && rect.bottom > bounds.top && rect.top < bounds.bottom);
}
type Snapshot = ReturnType<typeof read>;

/** Measure only structural updates, before React mutates rows. No polling or playback subscriptions. */
export class MotionRows extends Component<Props, unknown, Snapshot> {
  private readonly exits = new Set<HTMLElement>();

  private clearExits() {
    for (const copy of this.exits) copy.remove();
    this.exits.clear();
  }

  componentWillUnmount() {
    this.clearExits();
  }

  render() {
    return null;
  }
  getSnapshotBeforeUpdate(prev: Props) {
    const { root, scope, order, selector } = this.props;
    if (!root.current || !canMove() || prev.scope !== scope || order === prev.order) return null;
    return read(root.current, selector, !this.props.timeline && this.props.animateExit !== false);
  }
  componentDidUpdate(_prev: Props, _state: unknown, before?: Snapshot) {
    const { root, selector, timeline } = this.props;
    if (
      _prev.order !== this.props.order ||
      _prev.scope !== this.props.scope ||
      _prev.view !== this.props.view
    ) {
      this.clearExits();
    }
    if (root.current && this.props.view !== _prev.view) {
      move(root.current, [{ opacity: 0.25 }, { opacity: 1 }]);
      return;
    }
    if (!before || !root.current || !canMove()) return;
    // Point guides are drawn outside the lanes. Keep both ends anchored during a fold.
    if (timeline && root.current.ownerDocument.querySelector('.desktop-tx-point-guide')) return;
    const old = new Map(before.map(({ node, rect }) => [node, rect]));
    for (const { node } of before) running.get(node)?.cancel();
    const after = read(root.current, selector);
    if (!after || (!before.length && after.length > 6)) return;
    for (const { node, rect } of after) {
      const from = old.get(node);
      const x = from && !timeline ? from.left - rect.left : 0;
      const y = from ? from.top - rect.top : 0;
      if (from && !x && !y) continue;
      const frames = from
        ? [{ translate: x + 'px ' + y + 'px' }, { translate: '0 0' }]
        : [{ opacity: 0.25 }, { opacity: 1 }];
      const animation = move(node, frames, from ? 'normal' : 'fast');
      if (animation) running.set(node, animation);
    }
    if (timeline || this.props.animateExit === false) return;
    const removed = before.filter(({ node }) => !node.isConnected);
    if (removed.length > 6) return;
    for (const { node, rect, opacity } of removed) {
      const copy = exitCopy(node);
      if (!copy) continue;
      Object.assign(copy.style, {
        position: 'fixed',
        left: rect.left + 'px',
        top: rect.top + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
        overflow: 'hidden',
      });
      document.body.append(copy);
      this.exits.add(copy);
      const end = () => {
        this.exits.delete(copy);
        copy.remove();
      };
      const animation = move(copy, [{ opacity }, { opacity: 0 }]);
      if (animation) void animation.finished.then(end, end);
      else end();
    }
  }
}
